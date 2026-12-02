import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { withRlsContext } from "@/db";
import * as schema from "@/db/schema";
import { requireAdminWithMfa } from "@/lib/auth/guards";
import { handleApiError, parseStrictJson } from "@/lib/security/http";
import { extractClientIpHash } from "@/lib/security/rate-limit";
import { sanitizePlainText } from "@/lib/security/sanitize";

const CreateProjectSchema = z
  .object({
    clientRequestId: z.string().min(1).max(100).optional().nullable(),
    title: z.string().trim().min(4).max(160),
    scopeSummary: z.string().trim().min(10).max(2000),
    requirements: z.string().trim().min(10).max(4000),
    isShowcasePublic: z.boolean().default(false),
    clientPermissionWritten: z.boolean().default(false),
    clientPermissionRef: z.string().trim().max(240).optional().default(""),
    publicSummary: z.string().trim().max(1500).optional().default(""),
    milestones: z
      .array(
        z
          .object({
            title: z.string().trim().min(3).max(120),
            description: z.string().trim().max(1000).default(""),
            dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()
          })
          .strict()
      )
      .max(12)
      .default([]),
    tasks: z
      .array(
        z
          .object({
            title: z.string().trim().min(3).max(140),
            description: z.string().trim().max(1500).default(""),
            assigneeId: z.string().min(1).max(100).optional().nullable()
          })
          .strict()
      )
      .max(30)
      .default([])
  })
  .strict();

export async function POST(request: Request): Promise<Response> {
  try {
    const session = await requireAdminWithMfa(request.headers);
    const parsed = await parseStrictJson(request, CreateProjectSchema);
    if (!parsed.ok) return parsed.response;

    if (
      parsed.data.isShowcasePublic &&
      (!parsed.data.clientPermissionWritten || !parsed.data.clientPermissionRef.trim())
    ) {
      return NextResponse.json(
        { error: "Public showcase requires written client permission and a reference" },
        { status: 400 }
      );
    }

    const projectId = crypto.randomUUID();
    const ipHash = extractClientIpHash(request);

    await withRlsContext(
      { userId: session.user.id, role: session.user.role },
      async (tx) => {
        if (parsed.data.clientRequestId) {
          await tx
            .update(schema.clientRequests)
            .set({ status: "accepted", triagedBy: session.user.id, triagedAt: new Date() })
            .where(eq(schema.clientRequests.id, parsed.data.clientRequestId));
        }

        await tx.insert(schema.lycanorProjects).values({
          id: projectId,
          clientRequestId: parsed.data.clientRequestId ?? null,
          title: sanitizePlainText(parsed.data.title),
          scopeSummary: sanitizePlainText(parsed.data.scopeSummary),
          requirements: sanitizePlainText(parsed.data.requirements),
          status: "active",
          isShowcasePublic: parsed.data.isShowcasePublic,
          clientPermissionWritten: parsed.data.clientPermissionWritten,
          clientPermissionRef: parsed.data.clientPermissionRef
            ? sanitizePlainText(parsed.data.clientPermissionRef)
            : null,
          publicSummary: sanitizePlainText(parsed.data.publicSummary),
          createdBy: session.user.id
        });

        for (let i = 0; i < parsed.data.milestones.length; i += 1) {
          const m = parsed.data.milestones[i]!;
          await tx.insert(schema.projectMilestones).values({
            id: crypto.randomUUID(),
            projectId,
            title: sanitizePlainText(m.title),
            description: sanitizePlainText(m.description),
            dueDate: m.dueDate ?? null,
            orderIndex: i + 1,
            status: "pending"
          });
        }

        for (const t of parsed.data.tasks) {
          await tx.insert(schema.projectTasks).values({
            id: crypto.randomUUID(),
            projectId,
            assigneeId: t.assigneeId ?? null,
            title: sanitizePlainText(t.title),
            description: sanitizePlainText(t.description),
            status: "todo"
          });
        }

        await tx.insert(schema.adminAuditLogs).values({
          id: crypto.randomUUID(),
          actorId: session.user.id,
          action: "project.create",
          targetType: "lycanor_project",
          targetId: projectId,
          metadata: {
            isShowcasePublic: parsed.data.isShowcasePublic,
            clientPermissionWritten: parsed.data.clientPermissionWritten
          },
          ipHash
        });
      }
    );

    return NextResponse.json({ id: projectId, ok: true }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "ops.project_create_failed");
  }
}
