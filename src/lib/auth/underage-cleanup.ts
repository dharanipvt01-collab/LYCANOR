import crypto from "node:crypto";
import { eq, or } from "drizzle-orm";
import { getDb } from "@/db";
import * as schema from "@/db/schema";

export async function suspendAndPurgeUnderageAccount(params: {
  targetUserId: string;
  actorId: string;
  ipHash?: string;
}): Promise<void> {
  const db = getDb();
  const scrubbedEmail = `purged-${crypto.randomUUID()}@redacted.invalid`;
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx
      .update(schema.user)
      .set({
        name: "Suspended Account",
        email: scrubbedEmail,
        emailVerified: false,
        image: null,
        status: "suspended_underage",
        ageVerifiedAt: null,
        consentAcceptedAt: null,
        deletedAt: now,
        updatedAt: now
      })
      .where(eq(schema.user.id, params.targetUserId));

    await tx.delete(schema.session).where(eq(schema.session.userId, params.targetUserId));
    await tx.delete(schema.account).where(eq(schema.account.userId, params.targetUserId));
    await tx.delete(schema.twoFactor).where(eq(schema.twoFactor.userId, params.targetUserId));
    await tx.delete(schema.profiles).where(eq(schema.profiles.userId, params.targetUserId));
    await tx.delete(schema.dailyLearningLogs).where(eq(schema.dailyLearningLogs.userId, params.targetUserId));
    await tx.delete(schema.userRoadmapProgress).where(eq(schema.userRoadmapProgress.userId, params.targetUserId));
    await tx.delete(schema.userSkills).where(eq(schema.userSkills.userId, params.targetUserId));
    await tx.delete(schema.posts).where(eq(schema.posts.authorId, params.targetUserId));
    await tx.delete(schema.notifications).where(eq(schema.notifications.userId, params.targetUserId));
    await tx
      .delete(schema.messages)
      .where(
        or(
          eq(schema.messages.senderId, params.targetUserId),
          eq(schema.messages.recipientId, params.targetUserId)
        )
      );
    await tx.delete(schema.lycaMessages).where(eq(schema.lycaMessages.userId, params.targetUserId));
    await tx.delete(schema.lycaDailyUsage).where(eq(schema.lycaDailyUsage.userId, params.targetUserId));
    await tx.delete(schema.uploadedFiles).where(eq(schema.uploadedFiles.ownerId, params.targetUserId));

    await tx.insert(schema.adminAuditLogs).values({
      id: crypto.randomUUID(),
      actorId: params.actorId,
      action: "user.suspend_underage_and_purge",
      targetType: "user",
      targetId: params.targetUserId,
      metadata: { reason: "under_18_compliance_purge" },
      ipHash: params.ipHash ?? ""
    });
  });
}
