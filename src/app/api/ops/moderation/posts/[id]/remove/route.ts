import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, withRlsContext } from "@/db";
import * as schema from "@/db/schema";
import { requireAdminWithMfa } from "@/lib/auth/guards";
import { handleApiError, parseStrictJson } from "@/lib/security/http";
import { extractClientIpHash } from "@/lib/security/rate-limit";
import { sanitizePlainText } from "@/lib/security/sanitize";

const RemovePostSchema = z
  .object({
    reason: z.string().trim().min(5).max(400)
  })
  .strict();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const session = await requireAdminWithMfa(request.headers);
    const parsed = await parseStrictJson(request, RemovePostSchema);
    if (!parsed.ok) return parsed.response;

    const { id: postId } = await context.params;
    const db = getDb();
    const ipHash = extractClientIpHash(request);

    const [post] = await db
      .select()
      .from(schema.posts)
      .where(eq(schema.posts.id, postId))
      .limit(1);

    if (!post) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const cleanReason = sanitizePlainText(parsed.data.reason);

    await db
      .update(schema.posts)
      .set({
        status: "removed_by_admin",
        removedReason: cleanReason,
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
          body: cleanReason,
          linkPath: "/post"
        });

        await tx.insert(schema.adminAuditLogs).values({
          id: crypto.randomUUID(),
          actorId: session.user.id,
          action: "post.remove_by_admin",
          targetType: "post",
          targetId: postId,
          metadata: { reason: cleanReason },
          ipHash
        });
      }
    );

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err, "ops.post_remove_failed");
  }
}
