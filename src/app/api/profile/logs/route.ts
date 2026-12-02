import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { withRlsContext } from "@/db";
import * as schema from "@/db/schema";
import { requireAuth } from "@/lib/auth/guards";
import { handleApiError, parseStrictJson } from "@/lib/security/http";
import { enforceRateLimit, extractClientIpHash } from "@/lib/security/rate-limit";
import { sanitizePlainText } from "@/lib/security/sanitize";

const CreateLearningLogSchema = z
  .object({
    logDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
    learningInput: z.string().trim().min(5, "Describe what you studied today").max(1200),
    achievementNote: z.string().trim().max(400).default(""),
    minutesSpent: z.number().int().min(5).max(720)
  })
  .strict();

export async function POST(request: Request): Promise<Response> {
  try {
    const session = await requireAuth(undefined, request.headers);
    const ipHash = extractClientIpHash(request);

    const limit = await enforceRateLimit(`logs:user:${session.user.id}:${ipHash}`, {
      windowSeconds: 3600,
      max: 20
    });
    if (!limit.ok) return limit.response;

    const parsed = await parseStrictJson(request, CreateLearningLogSchema);
    if (!parsed.ok) return parsed.response;

    const cleanInput = sanitizePlainText(parsed.data.learningInput);
    const cleanAchievement = sanitizePlainText(parsed.data.achievementNote);
    if (cleanInput.length < 5) {
      return NextResponse.json({ error: "Learning log must contain valid text" }, { status: 400 });
    }

    const id = crypto.randomUUID();
    await withRlsContext({ userId: session.user.id, role: session.user.role }, async (tx) => {
      await tx.insert(schema.dailyLearningLogs).values({
        id,
        userId: session.user.id,
        logDate: parsed.data.logDate,
        learningInput: cleanInput,
        achievementNote: cleanAchievement,
        minutesSpent: parsed.data.minutesSpent
      });
    });

    return NextResponse.json({ id, ok: true }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "profile.logs_create_failed");
  }
}
