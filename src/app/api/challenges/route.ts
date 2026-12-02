import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
import { requireAuth } from "@/lib/auth/guards";
import { handleApiError } from "@/lib/security/http";

export async function GET(request: Request): Promise<Response> {
  try {
    const session = await requireAuth(undefined, request.headers);
    const db = getDb();

    const list = await db
      .select()
      .from(schema.challenges)
      .orderBy(desc(schema.challenges.startsAt))
      .limit(20);

    const entries = await db
      .select({
        challengeId: schema.challengeEntries.challengeId,
        userId: schema.challengeEntries.userId,
        displayName: schema.profiles.displayName,
        submissionSummary: schema.challengeEntries.submissionSummary,
        score: schema.challengeEntries.score,
        submittedAt: schema.challengeEntries.submittedAt
      })
      .from(schema.challengeEntries)
      .innerJoin(schema.profiles, eq(schema.profiles.userId, schema.challengeEntries.userId))
      .orderBy(desc(schema.challengeEntries.score), desc(schema.challengeEntries.submittedAt));

    return NextResponse.json({
      challenges: list.map((c) => {
        const challengeEntries = entries.filter((e) => e.challengeId === c.id);
        const myEntry = challengeEntries.find((e) => e.userId === session.user.id) ?? null;
        return {
          ...c,
          entryCount: challengeEntries.length,
          myEntry,
          standings: challengeEntries.slice(0, 10).map((e) => ({
            userId: e.userId,
            displayName: e.displayName,
            score: e.score,
            submittedAt: e.submittedAt
          }))
        };
      })
    });
  } catch (err) {
    return handleApiError(err, "challenges.list_failed");
  }
}
