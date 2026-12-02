import { NextResponse } from "next/server";
import { eq, or } from "drizzle-orm";
import { getDb, withRlsContext } from "@/db";
import * as schema from "@/db/schema";
import { requireAuth } from "@/lib/auth/guards";
import { handleApiError } from "@/lib/security/http";

export async function GET(request: Request): Promise<Response> {
  try {
    const session = await requireAuth(undefined, request.headers);
    const db = getDb();

    const [accountUser] = await db
      .select({
        id: schema.user.id,
        name: schema.user.name,
        email: schema.user.email,
        emailVerified: schema.user.emailVerified,
        role: schema.user.role,
        status: schema.user.status,
        ageVerifiedAt: schema.user.ageVerifiedAt,
        consentAcceptedAt: schema.user.consentAcceptedAt,
        consentVersion: schema.user.consentVersion,
        createdAt: schema.user.createdAt
      })
      .from(schema.user)
      .where(eq(schema.user.id, session.user.id))
      .limit(1);

    const [profile] = await db
      .select()
      .from(schema.profiles)
      .where(eq(schema.profiles.userId, session.user.id))
      .limit(1);

    const skills = await db
      .select()
      .from(schema.userSkills)
      .where(eq(schema.userSkills.userId, session.user.id));

    const posts = await db
      .select()
      .from(schema.posts)
      .where(eq(schema.posts.authorId, session.user.id));

    const challengeEntries = await db
      .select()
      .from(schema.challengeEntries)
      .where(eq(schema.challengeEntries.userId, session.user.id));

    const rlsData = await withRlsContext(
      { userId: session.user.id, role: session.user.role },
      async (tx) => {
        const learningLogs = await tx
          .select()
          .from(schema.dailyLearningLogs)
          .where(eq(schema.dailyLearningLogs.userId, session.user.id));
        const roadmapProgress = await tx
          .select()
          .from(schema.userRoadmapProgress)
          .where(eq(schema.userRoadmapProgress.userId, session.user.id));
        const notifications = await tx
          .select()
          .from(schema.notifications)
          .where(eq(schema.notifications.userId, session.user.id));
        const messages = await tx
          .select()
          .from(schema.messages)
          .where(
            or(
              eq(schema.messages.senderId, session.user.id),
              eq(schema.messages.recipientId, session.user.id)
            )
          );
        const lycaMessages = await tx
          .select()
          .from(schema.lycaMessages)
          .where(eq(schema.lycaMessages.userId, session.user.id));

        return { learningLogs, roadmapProgress, notifications, messages, lycaMessages };
      }
    );

    const payload = {
      exportedAt: new Date().toISOString(),
      account: accountUser ?? null,
      profile: profile ?? null,
      skills,
      posts,
      challengeEntries,
      ...rlsData
    };

    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": 'attachment; filename="lycanor-account-export.json"',
        "Cache-Control": "private, no-store"
      }
    });
  } catch (err) {
    return handleApiError(err, "account.export_failed");
  }
}
