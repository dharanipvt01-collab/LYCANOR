import { NextResponse } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
import { requireAuth } from "@/lib/auth/guards";
import { handleApiError } from "@/lib/security/http";

export async function GET(request: Request): Promise<Response> {
  try {
    const session = await requireAuth(["mentor", "admin"], request.headers);
    const db = getDb();

    const reviewerMemberships =
      session.user.role === "admin"
        ? await db.select({ projectId: schema.lycanorProjects.id }).from(schema.lycanorProjects)
        : await db
            .select({ projectId: schema.projectMembers.projectId })
            .from(schema.projectMembers)
            .where(
              and(
                eq(schema.projectMembers.userId, session.user.id),
                eq(schema.projectMembers.memberRole, "reviewer")
              )
            );

    const projectIds = reviewerMemberships.map((r) => r.projectId);
    const submissions =
      projectIds.length > 0
        ? await db
            .select({
              id: schema.taskSubmissions.id,
              taskId: schema.taskSubmissions.taskId,
              taskTitle: schema.projectTasks.title,
              taskStatus: schema.projectTasks.status,
              projectId: schema.projectTasks.projectId,
              projectTitle: schema.lycanorProjects.title,
              submittedBy: schema.taskSubmissions.submittedBy,
              submitterName: schema.profiles.displayName,
              summary: schema.taskSubmissions.summary,
              artifactFileId: schema.taskSubmissions.artifactFileId,
              createdAt: schema.taskSubmissions.createdAt
            })
            .from(schema.taskSubmissions)
            .innerJoin(schema.projectTasks, eq(schema.projectTasks.id, schema.taskSubmissions.taskId))
            .innerJoin(
              schema.lycanorProjects,
              eq(schema.lycanorProjects.id, schema.projectTasks.projectId)
            )
            .innerJoin(schema.profiles, eq(schema.profiles.userId, schema.taskSubmissions.submittedBy))
            .where(inArray(schema.projectTasks.projectId, projectIds))
            .orderBy(desc(schema.taskSubmissions.createdAt))
            .limit(40)
        : [];

    const pendingSkills = await db
      .select({
        id: schema.userSkills.id,
        userId: schema.userSkills.userId,
        studentName: schema.profiles.displayName,
        skillName: schema.skills.name,
        evidenceNote: schema.userSkills.evidenceNote,
        verificationStatus: schema.userSkills.verificationStatus
      })
      .from(schema.userSkills)
      .innerJoin(schema.profiles, eq(schema.profiles.userId, schema.userSkills.userId))
      .innerJoin(schema.skills, eq(schema.skills.id, schema.userSkills.skillId))
      .where(eq(schema.userSkills.verificationStatus, "self_declared"))
      .limit(50);

    return NextResponse.json({
      submissions,
      pendingSkills
    });
  } catch (err) {
    return handleApiError(err, "reviewer.list_failed");
  }
}
