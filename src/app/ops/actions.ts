"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, withRlsContext } from "@/db";
import * as schema from "@/db/schema";
import { requireAdminWithMfa } from "@/lib/auth/guards";
import { suspendAndPurgeUnderageAccount } from "@/lib/auth/underage-cleanup";
import { sendTransactionalEmail } from "@/lib/email";
import { sanitizePlainText } from "@/lib/security/sanitize";

function strField(formData: FormData, key: string): string {
  const val = formData.get(key);
  return typeof val === "string" ? val : "";
}

export async function triageRequestAction(formData: FormData): Promise<void> {
  const session = await requireAdminWithMfa();
  const parsed = z
    .object({
      requestId: z.string().min(1).max(100),
      status: z.enum(["accepted", "rejected", "needs_details"]),
      triageNotes: z.string().trim().max(1500).default("")
    })
    .strict()
    .parse({
      requestId: strField(formData, "requestId"),
      status: strField(formData, "status"),
      triageNotes: strField(formData, "triageNotes")
    });

  await withRlsContext({ userId: session.user.id, role: session.user.role }, async (tx) => {
    await tx
      .update(schema.clientRequests)
      .set({
        status: parsed.status,
        triageNotes: sanitizePlainText(parsed.triageNotes),
        triagedBy: session.user.id,
        triagedAt: new Date()
      })
      .where(eq(schema.clientRequests.id, parsed.requestId));

    await tx.insert(schema.adminAuditLogs).values({
      id: crypto.randomUUID(),
      actorId: session.user.id,
      action: "client_request.triage",
      targetType: "client_request",
      targetId: parsed.requestId,
      metadata: { status: parsed.status },
      ipHash: "server-action"
    });
  });

  revalidatePath("/ops");
}

export async function createProjectAction(formData: FormData): Promise<void> {
  const session = await requireAdminWithMfa();
  const parsed = z
    .object({
      clientRequestId: z.string().max(100).optional(),
      title: z.string().trim().min(4).max(160),
      scopeSummary: z.string().trim().min(10).max(2000),
      requirements: z.string().trim().min(10).max(4000),
      taskTitle: z.string().trim().max(140).default(""),
      taskDescription: z.string().trim().max(1500).default("")
    })
    .strict()
    .parse({
      clientRequestId: strField(formData, "clientRequestId") || undefined,
      title: strField(formData, "title"),
      scopeSummary: strField(formData, "scopeSummary"),
      requirements: strField(formData, "requirements"),
      taskTitle: strField(formData, "taskTitle"),
      taskDescription: strField(formData, "taskDescription")
    });

  const projectId = crypto.randomUUID();
  await withRlsContext({ userId: session.user.id, role: session.user.role }, async (tx) => {
    if (parsed.clientRequestId) {
      await tx
        .update(schema.clientRequests)
        .set({ status: "accepted", triagedBy: session.user.id, triagedAt: new Date() })
        .where(eq(schema.clientRequests.id, parsed.clientRequestId));
    }

    await tx.insert(schema.lycanorProjects).values({
      id: projectId,
      clientRequestId: parsed.clientRequestId ?? null,
      title: sanitizePlainText(parsed.title),
      scopeSummary: sanitizePlainText(parsed.scopeSummary),
      requirements: sanitizePlainText(parsed.requirements),
      status: "active",
      isShowcasePublic: false,
      clientPermissionWritten: false,
      createdBy: session.user.id
    });

    if (parsed.taskTitle.length >= 3) {
      await tx.insert(schema.projectTasks).values({
        id: crypto.randomUUID(),
        projectId,
        title: sanitizePlainText(parsed.taskTitle),
        description: sanitizePlainText(parsed.taskDescription),
        status: "todo"
      });
    }

    await tx.insert(schema.adminAuditLogs).values({
      id: crypto.randomUUID(),
      actorId: session.user.id,
      action: "project.create",
      targetType: "lycanor_project",
      targetId: projectId,
      metadata: { clientRequestId: parsed.clientRequestId ?? null },
      ipHash: "server-action"
    });
  });

  revalidatePath("/ops");
}

export async function assignMemberAction(formData: FormData): Promise<void> {
  const session = await requireAdminWithMfa();
  const parsed = z
    .object({
      projectId: z.string().min(1).max(100),
      userId: z.string().min(1).max(100),
      memberRole: z.enum(["student", "reviewer"])
    })
    .strict()
    .parse({
      projectId: strField(formData, "projectId"),
      userId: strField(formData, "userId"),
      memberRole: strField(formData, "memberRole")
    });

  const [targetUser] = await getDb()
    .select({ id: schema.user.id, role: schema.user.role, status: schema.user.status })
    .from(schema.user)
    .where(and(eq(schema.user.id, parsed.userId), eq(schema.user.status, "active")))
    .limit(1);

  if (!targetUser) return;
  if (parsed.memberRole === "reviewer" && targetUser.role === "student") return;

  await withRlsContext(
    { userId: session.user.id, role: session.user.role, context: "system_notify" },
    async (tx) => {
      const [project] = await tx
        .select({ id: schema.lycanorProjects.id, title: schema.lycanorProjects.title })
        .from(schema.lycanorProjects)
        .where(eq(schema.lycanorProjects.id, parsed.projectId))
        .limit(1);
      if (!project) return;

      await tx
        .insert(schema.projectMembers)
        .values({
          id: crypto.randomUUID(),
          projectId: parsed.projectId,
          userId: targetUser.id,
          memberRole: parsed.memberRole,
          payoutStatus: "pending",
          assignedBy: session.user.id
        })
        .onConflictDoUpdate({
          target: [schema.projectMembers.projectId, schema.projectMembers.userId],
          set: { memberRole: parsed.memberRole, assignedBy: session.user.id }
        });

      await tx.insert(schema.notifications).values({
        id: crypto.randomUUID(),
        userId: targetUser.id,
        type: "project_assigned",
        title: `Assigned to project: ${project.title}`,
        body: `You have been assigned as ${parsed.memberRole}.`,
        linkPath: `/projects/${parsed.projectId}`
      });

      await tx.insert(schema.adminAuditLogs).values({
        id: crypto.randomUUID(),
        actorId: session.user.id,
        action: "project.assign_member",
        targetType: "lycanor_project",
        targetId: parsed.projectId,
        metadata: { userId: targetUser.id, memberRole: parsed.memberRole },
        ipHash: "server-action"
      });
    }
  );

  revalidatePath("/ops");
}

export async function updatePayoutAction(formData: FormData): Promise<void> {
  const session = await requireAdminWithMfa();
  const parsed = z
    .object({
      projectId: z.string().min(1).max(100),
      userId: z.string().min(1).max(100),
      payoutStatus: z.enum(["pending", "approved", "paid"])
    })
    .strict()
    .parse({
      projectId: strField(formData, "projectId"),
      userId: strField(formData, "userId"),
      payoutStatus: strField(formData, "payoutStatus")
    });

  await withRlsContext({ userId: session.user.id, role: session.user.role }, async (tx) => {
    const [member] = await tx
      .select({ id: schema.projectMembers.id })
      .from(schema.projectMembers)
      .where(
        and(
          eq(schema.projectMembers.projectId, parsed.projectId),
          eq(schema.projectMembers.userId, parsed.userId)
        )
      )
      .limit(1);
    if (!member) return;

    await tx
      .update(schema.projectMembers)
      .set({
        payoutStatus: parsed.payoutStatus,
        payoutUpdatedBy: session.user.id,
        payoutUpdatedAt: new Date()
      })
      .where(eq(schema.projectMembers.id, member.id));

    await tx.insert(schema.adminAuditLogs).values({
      id: crypto.randomUUID(),
      actorId: session.user.id,
      action: "project.update_payout_status",
      targetType: "project_member",
      targetId: member.id,
      metadata: { payoutStatus: parsed.payoutStatus },
      ipHash: "server-action"
    });
  });

  revalidatePath("/ops");
}

export async function draftDigestAction(formData: FormData): Promise<void> {
  const session = await requireAdminWithMfa();
  const parsed = z
    .object({
      projectId: z.string().min(1).max(100),
      subject: z.string().trim().min(5).max(160),
      body: z.string().trim().min(20).max(5000)
    })
    .strict()
    .parse({
      projectId: strField(formData, "projectId"),
      subject: strField(formData, "subject"),
      body: strField(formData, "body")
    });

  const digestId = crypto.randomUUID();
  await withRlsContext({ userId: session.user.id, role: session.user.role }, async (tx) => {
    await tx.insert(schema.clientDigests).values({
      id: digestId,
      projectId: parsed.projectId,
      subject: sanitizePlainText(parsed.subject),
      body: sanitizePlainText(parsed.body),
      status: "draft",
      draftedBy: session.user.id
    });

    await tx.insert(schema.adminAuditLogs).values({
      id: crypto.randomUUID(),
      actorId: session.user.id,
      action: "digest.draft",
      targetType: "client_digest",
      targetId: digestId,
      metadata: { projectId: parsed.projectId },
      ipHash: "server-action"
    });
  });

  revalidatePath("/ops");
}

export async function approveSendDigestAction(formData: FormData): Promise<void> {
  const session = await requireAdminWithMfa();
  const digestId = z.string().min(1).max(100).parse(strField(formData, "digestId"));

  const emailInfo = await withRlsContext(
    { userId: session.user.id, role: session.user.role },
    async (tx) => {
      const [digest] = await tx
        .select()
        .from(schema.clientDigests)
        .where(eq(schema.clientDigests.id, digestId))
        .limit(1);
      if (!digest || digest.status === "sent") return null;

      const [project] = await tx
        .select({ clientRequestId: schema.lycanorProjects.clientRequestId })
        .from(schema.lycanorProjects)
        .where(eq(schema.lycanorProjects.id, digest.projectId))
        .limit(1);
      if (!project?.clientRequestId) return null;

      const [clientReq] = await tx
        .select({
          contactEmail: schema.clientRequests.contactEmail,
          contactName: schema.clientRequests.contactName
        })
        .from(schema.clientRequests)
        .where(eq(schema.clientRequests.id, project.clientRequestId))
        .limit(1);
      if (!clientReq?.contactEmail) return null;

      const now = new Date();
      await tx
        .update(schema.clientDigests)
        .set({ status: "sent", approvedBy: session.user.id, approvedAt: now, sentAt: now })
        .where(eq(schema.clientDigests.id, digestId));

      await tx.insert(schema.adminAuditLogs).values({
        id: crypto.randomUUID(),
        actorId: session.user.id,
        action: "digest.approve_and_send",
        targetType: "client_digest",
        targetId: digestId,
        metadata: { projectId: digest.projectId },
        ipHash: "server-action"
      });

      return {
        to: clientReq.contactEmail,
        contactName: clientReq.contactName,
        subject: digest.subject,
        body: digest.body
      };
    }
  );

  if (emailInfo) {
    await sendTransactionalEmail({
      to: emailInfo.to,
      subject: emailInfo.subject,
      text: `Hello ${emailInfo.contactName},\n\n${emailInfo.body}\n\nRegards,\nLYCANOR Delivery Team`
    });
  }

  revalidatePath("/ops");
}

export async function createServiceAction(formData: FormData): Promise<void> {
  const session = await requireAdminWithMfa();
  const parsed = z
    .object({
      slug: z
        .string()
        .trim()
        .min(2)
        .max(60)
        .regex(/^[a-z0-9-]+$/),
      title: z.string().trim().min(2).max(100),
      summary: z.string().trim().min(10).max(300),
      description: z.string().trim().min(20).max(2000),
      deliverables: z.string().trim().min(10).max(1000)
    })
    .strict()
    .parse({
      slug: strField(formData, "slug"),
      title: strField(formData, "title"),
      summary: strField(formData, "summary"),
      description: strField(formData, "description"),
      deliverables: strField(formData, "deliverables")
    });

  const id = crypto.randomUUID();
  await getDb().insert(schema.services).values({
    id,
    slug: parsed.slug,
    title: sanitizePlainText(parsed.title),
    summary: sanitizePlainText(parsed.summary),
    description: sanitizePlainText(parsed.description),
    deliverables: sanitizePlainText(parsed.deliverables),
    isActive: true,
    createdBy: session.user.id
  });

  await withRlsContext({ userId: session.user.id, role: session.user.role }, async (tx) => {
    await tx.insert(schema.adminAuditLogs).values({
      id: crypto.randomUUID(),
      actorId: session.user.id,
      action: "service.create",
      targetType: "service",
      targetId: id,
      metadata: { slug: parsed.slug },
      ipHash: "server-action"
    });
  });

  revalidatePath("/ops");
  revalidatePath("/services");
}

export async function removeReportedPostAction(formData: FormData): Promise<void> {
  const session = await requireAdminWithMfa();
  const postId = z.string().min(1).max(100).parse(strField(formData, "postId"));
  const db = getDb();

  const [post] = await db.select().from(schema.posts).where(eq(schema.posts.id, postId)).limit(1);
  if (!post) return;

  const reason = "Removed by Lycanor staff after report review.";
  await db
    .update(schema.posts)
    .set({
      status: "removed_by_admin",
      removedReason: reason,
      removedBy: session.user.id,
      updatedAt: new Date()
    })
    .where(eq(schema.posts.id, postId));

  await db
    .update(schema.postReports)
    .set({ status: "reviewed", reviewedBy: session.user.id })
    .where(eq(schema.postReports.postId, postId));

  await withRlsContext(
    { userId: session.user.id, role: session.user.role, context: "system_notify" },
    async (tx) => {
      await tx.insert(schema.notifications).values({
        id: crypto.randomUUID(),
        userId: post.authorId,
        type: "moderation",
        title: "Post removed by Lycanor staff",
        body: reason,
        linkPath: "/post"
      });
      await tx.insert(schema.adminAuditLogs).values({
        id: crypto.randomUUID(),
        actorId: session.user.id,
        action: "post.remove_by_admin",
        targetType: "post",
        targetId: postId,
        metadata: { reason },
        ipHash: "server-action"
      });
    }
  );

  revalidatePath("/ops");
}

export async function suspendUnderageUserAction(formData: FormData): Promise<void> {
  const session = await requireAdminWithMfa();
  const targetUserId = z.string().min(1).max(100).parse(strField(formData, "userId"));
  if (targetUserId === session.user.id) return;

  await suspendAndPurgeUnderageAccount({
    targetUserId,
    actorId: session.user.id,
    ipHash: "server-action"
  });

  revalidatePath("/ops");
}
