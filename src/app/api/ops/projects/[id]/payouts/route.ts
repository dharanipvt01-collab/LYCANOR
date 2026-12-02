import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { withRlsContext } from "@/db";
import * as schema from "@/db/schema";
import { requireAdminWithMfa } from "@/lib/auth/guards";
import { handleApiError, parseStrictJson } from "@/lib/security/http";
import { extractClientIpHash } from "@/lib/security/rate-limit";

const UpdatePayoutSchema = z
  .object({
    userId: z.string().min(1).max(100),
    payoutStatus: z.enum(["pending", "approved", "paid"])
  })
  .strict();

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const session = await requireAdminWithMfa(request.headers);
    const parsed = await parseStrictJson(request, UpdatePayoutSchema);
    if (!parsed.ok) return parsed.response;

    const { id: projectId } = await context.params;
    const ipHash = extractClientIpHash(request);

    const updated = await withRlsContext(
      { userId: session.user.id, role: session.user.role },
      async (tx) => {
        const [member] = await tx
          .select()
          .from(schema.projectMembers)
          .where(
            and(
              eq(schema.projectMembers.projectId, projectId),
              eq(schema.projectMembers.userId, parsed.data.userId)
            )
          )
          .limit(1);

        if (!member) return false;

        await tx
          .update(schema.projectMembers)
          .set({
            payoutStatus: parsed.data.payoutStatus,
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
          metadata: { projectId, payoutStatus: parsed.data.payoutStatus },
          ipHash
        });

        return true;
      }
    );

    if (!updated) {
      return NextResponse.json({ error: "Project member not found" }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err, "ops.payout_update_failed");
  }
}
