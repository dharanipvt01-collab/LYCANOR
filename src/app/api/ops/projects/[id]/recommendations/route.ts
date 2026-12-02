import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, withRlsContext } from "@/db";
import * as schema from "@/db/schema";
import { requireAdminWithMfa } from "@/lib/auth/guards";
import { handleApiError } from "@/lib/security/http";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const session = await requireAdminWithMfa(request.headers);
    const { id: projectId } = await context.params;
    const db = getDb();

    const projectInfo = await withRlsContext(
      { userId: session.user.id, role: session.user.role },
      async (tx) => {
        const [proj] = await tx
          .select()
          .from(schema.lycanorProjects)
          .where(eq(schema.lycanorProjects.id, projectId))
          .limit(1);
        if (!proj) return null;

        let skillsNeeded: string[] = [];
        if (proj.clientRequestId) {
          const [reqRow] = await tx
            .select({ skillsNeeded: schema.clientRequests.skillsNeeded })
            .from(schema.clientRequests)
            .where(eq(schema.clientRequests.id, proj.clientRequestId))
            .limit(1);
          skillsNeeded = reqRow?.skillsNeeded ?? [];
        }
        return { proj, skillsNeeded };
      }
    );

    if (!projectInfo) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const activeStudents = await db
      .select({
        userId: schema.user.id,
        displayName: schema.profiles.displayName,
        headline: schema.profiles.headline
      })
      .from(schema.user)
      .innerJoin(schema.profiles, eq(schema.profiles.userId, schema.user.id))
      .where(and(eq(schema.user.role, "student"), eq(schema.user.status, "active")));

    const verifiedSkills = await db
      .select({
        userId: schema.userSkills.userId,
        skillName: schema.skills.name
      })
      .from(schema.userSkills)
      .innerJoin(schema.skills, eq(schema.skills.id, schema.userSkills.skillId))
      .where(eq(schema.userSkills.verificationStatus, "verified"));

    const neededLower = new Set(projectInfo.skillsNeeded.map((s) => s.toLowerCase()));
    const candidates = activeStudents
      .map((student) => {
        const verified = verifiedSkills
          .filter((vs) => vs.userId === student.userId)
          .map((vs) => vs.skillName);
        const matchScore = verified.reduce(
          (acc, skill) => acc + (neededLower.size === 0 || neededLower.has(skill.toLowerCase()) ? 2 : 1),
          0
        );
        return {
          userId: student.userId,
          displayName: student.displayName,
          headline: student.headline,
          verifiedSkills: verified,
          matchScore
        };
      })
      .sort((a, b) => b.matchScore - a.matchScore)
      .slice(0, 15);

    return NextResponse.json({
      advisoryOnly: true,
      humanDecisionRequired: true,
      candidates
    });
  } catch (err) {
    return handleApiError(err, "ops.recommendations_failed");
  }
}
