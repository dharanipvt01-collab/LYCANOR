import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, withRlsContext } from "@/db";
import * as schema from "@/db/schema";
import { requireAdminWithMfa } from "@/lib/auth/guards";
import { handleApiError, parseStrictJson } from "@/lib/security/http";
import { extractClientIpHash } from "@/lib/security/rate-limit";

const AssignMemberSchema = z
  .object({
    userId: z.string().min(1).max(100),
    memberRole: z.enum(["student", "reviewer"]),
    aiRecommended: z.boolean().optional().default(false)
  })
  .strict();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const session = await requireAdminWithMfa(request.headers);
    const parsed = await parseStrictJson(request, AssignMemberSchema);
    if (!parsed.ok) return parsed.response;

    const { id: projectId } = await context.params;
    const db = getDb();
    const ipHash = extractClientIpHash(request);

    const [targetUser] = await db
      .select({ id: schema.user.id, role: schema.user.role, status: schema.user.status })
      .from(schema.user)
      .where(and(eq(schema.user.id, parsed.data.userId), eq(schema.user.status, "active")))
      .limit(1);

    if (!targetUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (parsed.data.memberRole === "reviewer" && targetUser.role === "student") {
      return NextResponse.json(
        { error: "Reviewers must hold mentor or admin role" },
        { status: 400 }
      );
    }

    const assigned = await withRlsContext(
      { userId: session.user.id, role: session.user.role, context: "system_notify" },
      async (tx) => {
        const [project] = await tx
          .select({ id: schema.lycanorProjects.id, title: schema.lycanorProjects.title })
          .from(schema.lycanorProjects)
          .where(eq(schema.lycanorProjects.id, projectId))
          .limit(1);

        if (!project) return null;

        await tx
          .insert(schema.projectMembers)
          .values({
            id: crypto.randomUUID(),
            projectId,
            userId: targetUser.id,
            memberRole: parsed.data.memberRole,
            aiRecommended: parsed.data.aiRecommended,
            payoutStatus: "pending",
            assignedBy: session.user.id
          })
          .onConflictDoUpdate({
            target: [schema.projectMembers.projectId, schema.projectMembers.userId],
            set: {
              memberRole: parsed.data.memberRole,
              aiRecommended: parsed.data.aiRecommended,
              assignedBy: session.user.id
            }
          });

        await tx.insert(schema.notifications).values({
          id: crypto.randomUUID(),
          userId: targetUser.id,
          type: "project_assigned",
          title: `Assigned to project: ${project.title}`,
          body: `You have been assigned as ${parsed.data.memberRole} on ${project.title}.`,
          linkPath: `/projects/${projectId}`
        });

        await tx.insert(schema.adminAuditLogs).values({
          id: crypto.randomUUID(),
          actorId: session.user.id,
          action: "project.assign_member",
          targetType: "lycanor_project",
          targetId: projectId,
          metadata: {
            memberUserId: targetUser.id,
            memberRole: parsed.data.memberRole,
            aiRecommended: parsed.data.aiRecommended
          },
          ipHash
        });

        return project;
      }
    );

    if (!assigned) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "ops.assign_member_failed");
  }
}
