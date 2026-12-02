import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
import { requireAuth } from "@/lib/auth/guards";
import { handleApiError } from "@/lib/security/http";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const session = await requireAuth(undefined, request.headers);
    const { id } = await context.params;
    const db = getDb();

    const [existing] = await db
      .select({ id: schema.posts.id, authorId: schema.posts.authorId })
      .from(schema.posts)
      .where(eq(schema.posts.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }
    if (existing.authorId !== session.user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await db
      .update(schema.posts)
      .set({ status: "deleted_by_author", updatedAt: new Date() })
      .where(and(eq(schema.posts.id, id), eq(schema.posts.authorId, session.user.id)));

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err, "posts.delete_failed");
  }
}
