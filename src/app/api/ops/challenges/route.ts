import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, withRlsContext } from "@/db";
import * as schema from "@/db/schema";
import { requireAdminWithMfa } from "@/lib/auth/guards";
import { handleApiError, parseStrictJson } from "@/lib/security/http";
import { extractClientIpHash } from "@/lib/security/rate-limit";
import { sanitizePlainText } from "@/lib/security/sanitize";

const CreateChallengeSchema = z
  .object({
    title: z.string().trim().min(4).max(140),
    description: z.string().trim().min(10).max(2000),
    startsAt: z.string().datetime(),
    endsAt: z.string().datetime(),
    status: z.enum(["upcoming", "active", "completed"]).default("active")
  })
  .strict();

export async function POST(request: Request): Promise<Response> {
  try {
    const session = await requireAdminWithMfa(request.headers);
    const parsed = await parseStrictJson(request, CreateChallengeSchema);
    if (!parsed.ok) return parsed.response;

    const id = crypto.randomUUID();
    const ipHash = extractClientIpHash(request);

    await getDb().insert(schema.challenges).values({
      id,
      title: sanitizePlainText(parsed.data.title),
      description: sanitizePlainText(parsed.data.description),
      startsAt: new Date(parsed.data.startsAt),
      endsAt: new Date(parsed.data.endsAt),
      status: parsed.data.status,
      createdBy: session.user.id
    });

    await withRlsContext({ userId: session.user.id, role: session.user.role }, async (tx) => {
      await tx.insert(schema.adminAuditLogs).values({
        id: crypto.randomUUID(),
        actorId: session.user.id,
        action: "challenge.create",
        targetType: "challenge",
        targetId: id,
        metadata: { status: parsed.data.status },
        ipHash
      });
    });

    return NextResponse.json({ id, ok: true }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "ops.challenge_create_failed");
  }
}
