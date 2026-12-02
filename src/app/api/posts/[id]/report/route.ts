import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
import { requireAuth } from "@/lib/auth/guards";
import { handleApiError, parseStrictJson } from "@/lib/security/http";
import { enforceRateLimit, extractClientIpHash } from "@/lib/security/rate-limit";
import { sanitizePlainText } from "@/lib/security/sanitize";

const ReportSchema = z
  .object({
    reason: z.string().trim().min(5, "Please describe the reason for reporting").max(500)
  })
  .strict();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const session = await requireAuth(undefined, request.headers);
    const ipHash = extractClientIpHash(request);

    const limit = await enforceRateLimit(`report:user:${session.user.id}:${ipHash}`, {
      windowSeconds: 3600,
      max: 10
    });
    if (!limit.ok) return limit.response;

    const parsed = await parseStrictJson(request, ReportSchema);
    if (!parsed.ok) return parsed.response;

    const { id } = await context.params;
    const db = getDb();

    const [post] = await db
      .select({ id: schema.posts.id, status: schema.posts.status })
      .from(schema.posts)
      .where(eq(schema.posts.id, id))
      .limit(1);

    if (!post || post.status !== "published") {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const cleanReason = sanitizePlainText(parsed.data.reason);
    if (cleanReason.length < 5) {
      return NextResponse.json({ error: "Valid report reason is required" }, { status: 400 });
    }

    await db
      .insert(schema.postReports)
      .values({
        id: crypto.randomUUID(),
        postId: post.id,
        reporterId: session.user.id,
        reason: cleanReason,
        status: "open"
      })
      .onConflictDoNothing();

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "posts.report_failed");
  }
}
