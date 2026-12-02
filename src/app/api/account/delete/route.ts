import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
import { verifyPasswordArgon2id } from "@/lib/auth";
import { requireAuth } from "@/lib/auth/guards";
import { handleApiError, parseStrictJson } from "@/lib/security/http";
import { deletePrivateUploadObject } from "@/lib/storage";

const DeleteAccountSchema = z
  .object({
    password: z.string().min(1, "Password is required"),
    confirmText: z.literal("DELETE", { error: "Type DELETE to confirm" })
  })
  .strict();

export async function POST(request: Request): Promise<Response> {
  try {
    const session = await requireAuth(undefined, request.headers);
    const parsed = await parseStrictJson(request, DeleteAccountSchema);
    if (!parsed.ok) return parsed.response;

    const db = getDb();
    const [credAccount] = await db
      .select({ password: schema.account.password })
      .from(schema.account)
      .where(
        and(
          eq(schema.account.userId, session.user.id),
          eq(schema.account.providerId, "credential")
        )
      )
      .limit(1);

    if (!credAccount?.password) {
      return NextResponse.json({ error: "Cannot verify account credentials" }, { status: 400 });
    }

    const validPassword = await verifyPasswordArgon2id({
      hash: credAccount.password,
      password: parsed.data.password
    });
    if (!validPassword) {
      return NextResponse.json({ error: "Incorrect password" }, { status: 403 });
    }

    const userFiles = await db
      .select({ storageKey: schema.uploadedFiles.storageKey })
      .from(schema.uploadedFiles)
      .where(eq(schema.uploadedFiles.ownerId, session.user.id));

    for (const file of userFiles) {
      await deletePrivateUploadObject(file.storageKey);
    }

    await db.delete(schema.session).where(eq(schema.session.userId, session.user.id));
    await db.delete(schema.user).where(eq(schema.user.id, session.user.id));

    const response = NextResponse.json({ ok: true });
    response.cookies.set("better-auth.session_token", "", {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0
    });
    return response;
  } catch (err) {
    return handleApiError(err, "account.delete_failed");
  }
}
