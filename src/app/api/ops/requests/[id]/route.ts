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

const TriageSchema = z
  .object({
    status: z.enum(["needs_details", "accepted", "rejected"]),
    triageNotes: z.string().trim().max(1500).default("")
  })
  .strict();

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const session = await requireAdminWithMfa(request.headers);
    const parsed = await parseStrictJson(request, TriageSchema);
    if (!parsed.ok) return parsed.response;

    const { id } = await context.params;
    const ipHash = extractClientIpHash(request);

    const updated = await withRlsContext(
      { userId: session.user.id, role: session.user.role },
      async (tx) => {
        const [existing] = await tx
          .select({ id: schema.clientRequests.id })
          .from(schema.clientRequests)
          .where(eq(schema.clientRequests.id, id))
          .limit(1);

        if (!existing) {
          return false;
        }

        await tx
          .update(schema.clientRequests)
          .set({
            status: parsed.data.status,
            triageNotes: sanitizePlainText(parsed.data.triageNotes),
            triagedBy: session.user.id,
            triagedAt: new Date()
          })
          .where(eq(schema.clientRequests.id, id));

        await tx.insert(schema.adminAuditLogs).values({
          id: crypto.randomUUID(),
          actorId: session.user.id,
          action: "client_request.triage",
          targetType: "client_request",
          targetId: id,
          metadata: { status: parsed.data.status },
          ipHash
        });

        return true;
      }
    );

    if (!updated) {
      return NextResponse.json({ error: "Client request not found" }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err, "ops.triage_failed");
  }
}
