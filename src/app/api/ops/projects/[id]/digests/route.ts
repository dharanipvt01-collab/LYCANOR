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

const DraftDigestSchema = z
  .object({
    subject: z.string().trim().min(5).max(160),
    body: z.string().trim().min(20).max(5000)
  })
  .strict();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const session = await requireAdminWithMfa(request.headers);
    const parsed = await parseStrictJson(request, DraftDigestSchema);
    if (!parsed.ok) return parsed.response;

    const { id: projectId } = await context.params;
    const ipHash = extractClientIpHash(request);
    const digestId = crypto.randomUUID();

    const created = await withRlsContext(
      { userId: session.user.id, role: session.user.role },
      async (tx) => {
        const [project] = await tx
          .select({ id: schema.lycanorProjects.id })
          .from(schema.lycanorProjects)
          .where(eq(schema.lycanorProjects.id, projectId))
          .limit(1);
        if (!project) return false;

        await tx.insert(schema.clientDigests).values({
          id: digestId,
          projectId,
          subject: sanitizePlainText(parsed.data.subject),
          body: sanitizePlainText(parsed.data.body),
          status: "draft",
          draftedBy: session.user.id
        });

        await tx.insert(schema.adminAuditLogs).values({
          id: crypto.randomUUID(),
          actorId: session.user.id,
          action: "digest.draft",
          targetType: "client_digest",
          targetId: digestId,
          metadata: { projectId },
          ipHash
        });

        return true;
      }
    );

    if (!created) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    return NextResponse.json({ id: digestId, ok: true }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "ops.digest_draft_failed");
  }
}
