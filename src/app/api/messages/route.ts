import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, withRlsContext } from "@/db";
import * as schema from "@/db/schema";
import { requireAuth } from "@/lib/auth/guards";
import { handleApiError, parseStrictJson } from "@/lib/security/http";
import { enforceRateLimit, extractClientIpHash } from "@/lib/security/rate-limit";
import { sanitizePlainText } from "@/lib/security/sanitize";

const SendMessageSchema = z
  .object({
    recipientId: z.string().min(1).max(100),
    projectId: z.string().min(1).max(100).optional(),
    body: z.string().trim().min(1, "Message cannot be empty").max(1500)
  })
  .strict();

export async function POST(request: Request): Promise<Response> {
  try {
    const session = await requireAuth(undefined, request.headers);
    const ipHash = extractClientIpHash(request);

    const ipLimit = await enforceRateLimit(`msg:ip:${ipHash}`, { windowSeconds: 300, max: 30 });
    if (!ipLimit.ok) return ipLimit.response;

    const userLimit = await enforceRateLimit(`msg:user:${session.user.id}`, {
      windowSeconds: 300,
      max: 20
    });
    if (!userLimit.ok) return userLimit.response;

    const parsed = await parseStrictJson(request, SendMessageSchema);
    if (!parsed.ok) return parsed.response;

    if (parsed.data.recipientId === session.user.id) {
      return NextResponse.json({ error: "Cannot message yourself" }, { status: 400 });
    }

    const cleanBody = sanitizePlainText(parsed.data.body);
    if (!cleanBody) {
      return NextResponse.json({ error: "Message text is required" }, { status: 400 });
    }

    const db = getDb();
    const [recipient] = await db
      .select({ id: schema.user.id, status: schema.user.status, emailVerified: schema.user.emailVerified })
      .from(schema.user)
      .where(eq(schema.user.id, parsed.data.recipientId))
      .limit(1);

    if (!recipient || recipient.status !== "active" || !recipient.emailVerified) {
      return NextResponse.json({ error: "Recipient not found" }, { status: 404 });
    }

    if (parsed.data.projectId && session.user.role !== "admin") {
      const [senderMember] = await db
        .select({ id: schema.projectMembers.id })
        .from(schema.projectMembers)
        .where(
          and(
            eq(schema.projectMembers.projectId, parsed.data.projectId),
            eq(schema.projectMembers.userId, session.user.id)
          )
        )
        .limit(1);
      if (!senderMember) {
        return NextResponse.json({ error: "Project access denied" }, { status: 403 });
      }
    }

    const id = crypto.randomUUID();
    await withRlsContext(
      { userId: session.user.id, role: session.user.role, context: "system_notify" },
      async (tx) => {
        await tx.insert(schema.messages).values({
          id,
          senderId: session.user.id,
          recipientId: recipient.id,
          projectId: parsed.data.projectId ?? null,
          body: cleanBody
        });

        await tx.insert(schema.notifications).values({
          id: crypto.randomUUID(),
          userId: recipient.id,
          type: "message",
          title: `New message from ${session.user.name}`,
          body: cleanBody.slice(0, 140),
          linkPath: "/home"
        });
      }
    );

    return NextResponse.json({ id, ok: true }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "messages.send_failed");
  }
}
