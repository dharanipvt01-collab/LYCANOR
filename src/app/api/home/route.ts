import { NextResponse } from "next/server";
import { and, asc, desc, eq, inArray, or } from "drizzle-orm";
import { getDb, withRlsContext } from "@/db";
import * as schema from "@/db/schema";
import { requireAuth } from "@/lib/auth/guards";
import { ensureCatalogSeeded } from "@/lib/domain/bootstrap";
import { handleApiError } from "@/lib/security/http";

export async function GET(request: Request): Promise<Response> {
  try {
    const session = await requireAuth(undefined, request.headers);
    await ensureCatalogSeeded();
    const db = getDb();

    const data = await withRlsContext(
      { userId: session.user.id, role: session.user.role },
      async (tx) => {
        const notifs = await tx
          .select()
          .from(schema.notifications)
          .where(eq(schema.notifications.userId, session.user.id))
          .orderBy(desc(schema.notifications.createdAt))
          .limit(20);

        const userMessages = await tx
          .select({
            id: schema.messages.id,
            senderId: schema.messages.senderId,
            recipientId: schema.messages.recipientId,
            projectId: schema.messages.projectId,
            body: schema.messages.body,
            readAt: schema.messages.readAt,
            createdAt: schema.messages.createdAt
          })
          .from(schema.messages)
          .where(
            or(
              eq(schema.messages.senderId, session.user.id),
              eq(schema.messages.recipientId, session.user.id)
            )
          )
          .orderBy(desc(schema.messages.createdAt))
          .limit(25);

        const [profile] = await tx
          .select()
          .from(schema.profiles)
          .where(eq(schema.profiles.userId, session.user.id))
          .limit(1);

        const enrolled = await tx
          .select({ serviceId: schema.serviceEnrollments.serviceId })
          .from(schema.serviceEnrollments)
          .where(eq(schema.serviceEnrollments.userId, session.user.id))
          .limit(1);

        const targetServiceId = profile?.primaryServiceId ?? enrolled[0]?.serviceId ?? null;
        const roadmapRows = targetServiceId
          ? await tx
              .select()
              .from(schema.roadmaps)
              .where(and(eq(schema.roadmaps.serviceId, targetServiceId), eq(schema.roadmaps.isPublished, true)))
              .limit(1)
          : await tx
              .select()
              .from(schema.roadmaps)
              .where(eq(schema.roadmaps.isPublished, true))
              .limit(1);

        const activeRoadmap = roadmapRows[0] ?? null;
        let todayTask: {
          stepId: string;
          title: string;
          description: string;
          estimatedMinutes: number;
          status: string;
        } | null = null;
        let percentComplete = 0;
        let completedSteps = 0;
        let totalSteps = 0;

        if (activeRoadmap) {
          const steps = await tx
            .select()
            .from(schema.roadmapSteps)
            .where(eq(schema.roadmapSteps.roadmapId, activeRoadmap.id))
            .orderBy(asc(schema.roadmapSteps.orderIndex));

          const progressRows = await tx
            .select()
            .from(schema.userRoadmapProgress)
            .where(
              and(
                eq(schema.userRoadmapProgress.userId, session.user.id),
                eq(schema.userRoadmapProgress.roadmapId, activeRoadmap.id)
              )
            );

          const statusMap = new Map(progressRows.map((p) => [p.stepId, p.status]));
          totalSteps = steps.length;
          completedSteps = steps.filter((s) => statusMap.get(s.id) === "completed").length;
          percentComplete = totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0;

          const nextIncomplete = steps.find((s) => statusMap.get(s.id) !== "completed");
          if (nextIncomplete) {
            todayTask = {
              stepId: nextIncomplete.id,
              title: nextIncomplete.title,
              description: nextIncomplete.description,
              estimatedMinutes: nextIncomplete.estimatedMinutes,
              status: statusMap.get(nextIncomplete.id) ?? "pending"
            };
          }
        }

        const myProjects = await tx
          .select({ projectId: schema.projectMembers.projectId })
          .from(schema.projectMembers)
          .where(eq(schema.projectMembers.userId, session.user.id));

        const myProjectIds = myProjects.map((m) => m.projectId);
        const feed = await tx
          .select()
          .from(schema.activityEvents)
          .where(
            myProjectIds.length > 0
              ? or(
                  eq(schema.activityEvents.visibility, "global"),
                  inArray(schema.activityEvents.projectId, myProjectIds)
                )
              : eq(schema.activityEvents.visibility, "global")
          )
          .orderBy(desc(schema.activityEvents.createdAt))
          .limit(20);

        return {
          notifications: notifs,
          unreadCount: notifs.filter((n) => !n.readAt).length,
          messages: userMessages,
          roadmap: activeRoadmap
            ? {
                id: activeRoadmap.id,
                title: activeRoadmap.title,
                percentComplete,
                completedSteps,
                totalSteps,
                todayTask
              }
            : null,
          activityFeed: feed
        };
      }
    );

    // Resolve safe display names for message participants without leaking emails
    const participantIds = Array.from(
      new Set(data.messages.flatMap((m) => [m.senderId, m.recipientId]))
    );
    const profiles =
      participantIds.length > 0
        ? await db
            .select({ userId: schema.profiles.userId, displayName: schema.profiles.displayName })
            .from(schema.profiles)
            .where(inArray(schema.profiles.userId, participantIds))
        : [];
    const nameMap = new Map(profiles.map((p) => [p.userId, p.displayName]));

    const peers = await db
      .select({
        userId: schema.user.id,
        displayName: schema.profiles.displayName,
        role: schema.user.role
      })
      .from(schema.user)
      .innerJoin(schema.profiles, eq(schema.profiles.userId, schema.user.id))
      .where(and(eq(schema.user.status, "active"), eq(schema.user.emailVerified, true)))
      .limit(50);

    return NextResponse.json({
      notifications: data.notifications,
      unreadCount: data.unreadCount,
      messages: data.messages.map((m) => ({
        ...m,
        senderName: nameMap.get(m.senderId) ?? "Member",
        recipientName: nameMap.get(m.recipientId) ?? "Member"
      })),
      peers: peers.filter((p) => p.userId !== session.user.id),
      roadmap: data.roadmap,
      activityFeed: data.activityFeed,
      unreadMessagesCount: data.messages.filter(
        (m) => m.recipientId === session.user.id && m.readAt === null
      ).length
    });
  } catch (err) {
    return handleApiError(err, "home.get_failed");
  }
}
