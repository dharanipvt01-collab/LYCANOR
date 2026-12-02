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

const SubmitChallengeSchema = z
  .object({
    submissionSummary: z.string().trim().min(10, "Describe your solution").max(1500)
  })
  .strict();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const session = await requireAuth(undefined, request.headers);
    const ipHash = extractClientIpHash(request);
    const limit = await enforceRateLimit(`challenge:${session.user.id}:${ipHash}`, {
      windowSeconds: 300,
      max: 10
    });
    if (!limit.ok) return limit.response;

    const parsed = await parseStrictJson(request, SubmitChallengeSchema);
    if (!parsed.ok) return parsed.response;

    const { id } = await context.params;
    const db = getDb();

    const [challenge] = await db
      .select()
      .from(schema.challenges)
      .where(eq(schema.challenges.id, id))
      .limit(1);

    if (!challenge || challenge.status !== "active") {
      return NextResponse.json({ error: "Active challenge not found" }, { status: 404 });
    }

    const cleanSummary = sanitizePlainText(parsed.data.submissionSummary);
    if (cleanSummary.length < 10) {
      return NextResponse.json({ error: "Submission summary must contain valid text" }, { status: 400 });
    }

    await db
      .insert(schema.challengeEntries)
      .values({
        id: crypto.randomUUID(),
        challengeId: challenge.id,
        userId: session.user.id,
        submissionSummary: cleanSummary,
        submittedAt: new Date()
      })
      .onConflictDoUpdate({
        target: [schema.challengeEntries.challengeId, schema.challengeEntries.userId],
        set: {
          submissionSummary: cleanSummary,
          submittedAt: new Date()
        }
      });

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "challenges.submit_failed");
  }
}
