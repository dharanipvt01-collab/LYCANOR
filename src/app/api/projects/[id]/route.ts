import { NextResponse } from "next/server";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb, withRlsContext } from "@/db";
import * as schema from "@/db/schema";
import { requireAuth } from "@/lib/auth/guards";
import { handleApiError } from "@/lib/security/http";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const session = await requireAuth(undefined, request.headers);
    const { id } = await context.params;
    const db = getDb();

    const detail = await withRlsContext(
      { userId: session.user.id, role: session.user.role },
      async (tx) => {
        const [project] = await tx
          .select()
          .from(schema.lycanorProjects)
          .where(eq(schema.lycanorProjects.id, id))
          .limit(1);

        if (!project) {
          return null;
        }

        const [membership] = await tx
          .select()
          .from(schema.projectMembers)
          .where(
            and(
              eq(schema.projectMembers.projectId, project.id),
              eq(schema.projectMembers.userId, session.user.id)
            )
          )
          .limit(1);

        const isAssignedOrAdmin = Boolean(membership) || session.user.role === "admin";
        const isPermittedShowcase =
          project.status === "completed" &&
          project.isShowcasePublic &&
          project.clientPermissionWritten;

        if (!isAssignedOrAdmin && !isPermittedShowcase) {
          return null;
        }

        if (!isAssignedOrAdmin && isPermittedShowcase) {
          // Strict read-only showcase response: no client contact details, tasks, or team payouts
          return {
            accessMode: "showcase" as const,
            project: {
              id: project.id,
              title: project.title,
              publicSummary: project.publicSummary,
              status: project.status,
              updatedAt: project.updatedAt
            }
          };
        }

        const milestones = await tx
          .select()
          .from(schema.projectMilestones)
          .where(eq(schema.projectMilestones.projectId, project.id))
          .orderBy(asc(schema.projectMilestones.orderIndex));

        const tasks = await tx
          .select()
          .from(schema.projectTasks)
          .where(eq(schema.projectTasks.projectId, project.id))
          .orderBy(asc(schema.projectTasks.createdAt));

        const members = await tx
          .select({
            id: schema.projectMembers.id,
            userId: schema.projectMembers.userId,
            memberRole: schema.projectMembers.memberRole,
            payoutStatus: schema.projectMembers.payoutStatus
          })
          .from(schema.projectMembers)
          .where(eq(schema.projectMembers.projectId, project.id));

        const taskIds = tasks.map((t) => t.id);
        const submissions =
          taskIds.length > 0
            ? await tx
                .select()
                .from(schema.taskSubmissions)
                .where(inArray(schema.taskSubmissions.taskId, taskIds))
                .orderBy(desc(schema.taskSubmissions.createdAt))
            : [];

        const submissionIds = submissions.map((s) => s.id);
        const reviews =
          submissionIds.length > 0
            ? await tx
                .select()
                .from(schema.submissionReviews)
                .where(inArray(schema.submissionReviews.submissionId, submissionIds))
                .orderBy(desc(schema.submissionReviews.createdAt))
            : [];

        return {
          accessMode: "member" as const,
          project: {
            id: project.id,
            title: project.title,
            scopeSummary: project.scopeSummary,
            requirements: project.requirements,
            status: project.status,
            isShowcasePublic: project.isShowcasePublic,
            clientPermissionWritten: project.clientPermissionWritten,
            updatedAt: project.updatedAt
          },
          myRole: membership?.memberRole ?? "admin",
          myPayoutStatus: membership?.payoutStatus ?? null,
          milestones,
          tasks,
          members,
          submissions,
          reviews
        };
      }
    );

    if (!detail) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    if (detail.accessMode === "showcase") {
      return NextResponse.json(detail);
    }

    const memberUserIds = Array.from(new Set(detail.members.map((m) => m.userId)));
    const memberProfiles =
      memberUserIds.length > 0
        ? await db
            .select({ userId: schema.profiles.userId, displayName: schema.profiles.displayName })
            .from(schema.profiles)
            .where(inArray(schema.profiles.userId, memberUserIds))
        : [];
    const nameMap = new Map(memberProfiles.map((p) => [p.userId, p.displayName]));

    return NextResponse.json({
      ...detail,
      members: detail.members.map((m) => ({
        userId: m.userId,
        displayName: nameMap.get(m.userId) ?? "Member",
        memberRole: m.memberRole,
        // Payout status is visible only to the member themselves or admin
        ...(m.userId === session.user.id || session.user.role === "admin"
          ? { payoutStatus: m.payoutStatus }
          : {})
      }))
    });
  } catch (err) {
    return handleApiError(err, "projects.detail_failed");
  }
}
