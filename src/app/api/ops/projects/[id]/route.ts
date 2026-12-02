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

const UpdateProjectSchema = z
  .object({
    status: z.enum(["scoping", "active", "in_review", "completed", "archived"]).optional(),
    isShowcasePublic: z.boolean().optional(),
    clientPermissionWritten: z.boolean().optional(),
    clientPermissionRef: z.string().trim().max(240).optional(),
    publicSummary: z.string().trim().max(1500).optional(),
    newTask: z
      .object({
        title: z.string().trim().min(3).max(140),
        description: z.string().trim().max(1500).default(""),
        assigneeId: z.string().min(1).max(100).optional().nullable()
      })
      .strict()
      .optional()
  })
  .strict();

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const session = await requireAdminWithMfa(request.headers);
    const parsed = await parseStrictJson(request, UpdateProjectSchema);
    if (!parsed.ok) return parsed.response;

    const { id: projectId } = await context.params;
    const ipHash = extractClientIpHash(request);

    const result = await withRlsContext(
      { userId: session.user.id, role: session.user.role },
      async (tx) => {
        const [existing] = await tx
          .select()
          .from(schema.lycanorProjects)
          .where(eq(schema.lycanorProjects.id, projectId))
          .limit(1);

        if (!existing) {
          return { ok: false as const, status: 404 as const, error: "Project not found" };
        }

        const nextPublic = parsed.data.isShowcasePublic ?? existing.isShowcasePublic;
        const nextPermission =
          parsed.data.clientPermissionWritten ?? existing.clientPermissionWritten;
        const nextRef =
          parsed.data.clientPermissionRef !== undefined
            ? parsed.data.clientPermissionRef
            : existing.clientPermissionRef;

        if (nextPublic && (!nextPermission || !nextRef?.trim())) {
          return {
            ok: false as const,
            status: 400 as const,
            error: "Cannot publish to showcase without written client permission and reference"
          };
        }

        await tx
          .update(schema.lycanorProjects)
          .set({
            ...(parsed.data.status ? { status: parsed.data.status } : {}),
            isShowcasePublic: nextPublic,
            clientPermissionWritten: nextPermission,
            clientPermissionRef: nextRef ? sanitizePlainText(nextRef) : null,
            ...(parsed.data.publicSummary !== undefined
              ? { publicSummary: sanitizePlainText(parsed.data.publicSummary) }
              : {}),
            updatedAt: new Date()
          })
          .where(eq(schema.lycanorProjects.id, projectId));

        if (parsed.data.newTask) {
          await tx.insert(schema.projectTasks).values({
            id: crypto.randomUUID(),
            projectId,
            title: sanitizePlainText(parsed.data.newTask.title),
            description: sanitizePlainText(parsed.data.newTask.description),
            assigneeId: parsed.data.newTask.assigneeId ?? null,
            status: "todo"
          });
        }

        await tx.insert(schema.adminAuditLogs).values({
          id: crypto.randomUUID(),
          actorId: session.user.id,
          action: "project.update",
          targetType: "lycanor_project",
          targetId: projectId,
          metadata: {
            status: parsed.data.status ?? existing.status,
            isShowcasePublic: nextPublic
          },
          ipHash
        });

        return { ok: true as const };
      }
    );

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err, "ops.project_update_failed");
  }
}
