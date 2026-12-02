import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { withRlsContext } from "@/db";
import * as schema from "@/db/schema";
import { requireAdminWithMfa } from "@/lib/auth/guards";
import { sendTransactionalEmail } from "@/lib/email";
import { handleApiError } from "@/lib/security/http";
import { extractClientIpHash } from "@/lib/security/rate-limit";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const session = await requireAdminWithMfa(request.headers);
    const { id: digestId } = await context.params;
    const ipHash = extractClientIpHash(request);

    const payload = await withRlsContext(
      { userId: session.user.id, role: session.user.role },
      async (tx) => {
        const [digest] = await tx
          .select()
          .from(schema.clientDigests)
          .where(eq(schema.clientDigests.id, digestId))
          .limit(1);

        if (!digest) {
          return { ok: false as const, status: 404 as const, error: "Digest not found" };
        }
        if (digest.status === "sent") {
          return { ok: false as const, status: 400 as const, error: "Digest already sent" };
        }

        const [project] = await tx
          .select()
          .from(schema.lycanorProjects)
          .where(eq(schema.lycanorProjects.id, digest.projectId))
          .limit(1);

        if (!project?.clientRequestId) {
          return {
            ok: false as const,
            status: 400 as const,
            error: "Project has no linked client intake contact email"
          };
        }

        const [clientReq] = await tx
          .select({ contactEmail: schema.clientRequests.contactEmail, contactName: schema.clientRequests.contactName })
          .from(schema.clientRequests)
          .where(eq(schema.clientRequests.id, project.clientRequestId))
          .limit(1);

        if (!clientReq?.contactEmail) {
          return {
            ok: false as const,
            status: 400 as const,
            error: "Client contact email not found"
          };
        }

        const now = new Date();
        await tx
          .update(schema.clientDigests)
          .set({
            status: "sent",
            approvedBy: session.user.id,
            approvedAt: now,
            sentAt: now
          })
          .where(eq(schema.clientDigests.id, digestId));

        await tx.insert(schema.adminAuditLogs).values({
          id: crypto.randomUUID(),
          actorId: session.user.id,
          action: "digest.approve_and_send",
          targetType: "client_digest",
          targetId: digestId,
          metadata: { projectId: digest.projectId },
          ipHash
        });

        return {
          ok: true as const,
          to: clientReq.contactEmail,
          contactName: clientReq.contactName,
          subject: digest.subject,
          body: digest.body
        };
      }
    );

    if (!payload.ok) {
      return NextResponse.json({ error: payload.error }, { status: payload.status });
    }

    await sendTransactionalEmail({
      to: payload.to,
      subject: payload.subject,
      text: `Hello ${payload.contactName},\n\n${payload.body}\n\nRegards,\nLYCANOR Delivery Team`
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err, "ops.digest_approve_failed");
  }
}
