import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
import { requireAdminWithMfa } from "@/lib/auth/guards";
import { suspendAndPurgeUnderageAccount } from "@/lib/auth/underage-cleanup";
import { handleApiError } from "@/lib/security/http";
import { extractClientIpHash } from "@/lib/security/rate-limit";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const session = await requireAdminWithMfa(request.headers);
    const { id: targetUserId } = await context.params;

    if (targetUserId === session.user.id) {
      return NextResponse.json({ error: "Cannot suspend your own active admin session" }, { status: 400 });
    }

    const [target] = await getDb()
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.id, targetUserId))
      .limit(1);

    if (!target) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    await suspendAndPurgeUnderageAccount({
      targetUserId,
      actorId: session.user.id,
      ipHash: extractClientIpHash(request)
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err, "ops.suspend_underage_failed");
  }
}
