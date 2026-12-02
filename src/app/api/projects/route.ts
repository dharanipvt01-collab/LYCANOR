import { NextResponse } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { withRlsContext } from "@/db";
import * as schema from "@/db/schema";
import { requireAuth } from "@/lib/auth/guards";
import { handleApiError } from "@/lib/security/http";

export async function GET(request: Request): Promise<Response> {
  try {
    const session = await requireAuth(undefined, request.headers);

    const result = await withRlsContext(
      { userId: session.user.id, role: session.user.role },
      async (tx) => {
        const myMemberships = await tx
          .select({
            projectId: schema.projectMembers.projectId,
            memberRole: schema.projectMembers.memberRole,
            payoutStatus: schema.projectMembers.payoutStatus
          })
          .from(schema.projectMembers)
          .where(eq(schema.projectMembers.userId, session.user.id));

        const myProjectIds = myMemberships.map((m) => m.projectId);
        const myProjects =
          session.user.role === "admin"
            ? await tx
                .select({
                  id: schema.lycanorProjects.id,
                  title: schema.lycanorProjects.title,
                  scopeSummary: schema.lycanorProjects.scopeSummary,
                  status: schema.lycanorProjects.status,
                  updatedAt: schema.lycanorProjects.updatedAt
                })
                .from(schema.lycanorProjects)
                .orderBy(desc(schema.lycanorProjects.updatedAt))
            : myProjectIds.length > 0
              ? await tx
                  .select({
                    id: schema.lycanorProjects.id,
                    title: schema.lycanorProjects.title,
                    scopeSummary: schema.lycanorProjects.scopeSummary,
                    status: schema.lycanorProjects.status,
                    updatedAt: schema.lycanorProjects.updatedAt
                  })
                  .from(schema.lycanorProjects)
                  .where(inArray(schema.lycanorProjects.id, myProjectIds))
                  .orderBy(desc(schema.lycanorProjects.updatedAt))
              : [];

        const membershipMap = new Map(myMemberships.map((m) => [m.projectId, m]));

        // Showcase exposes only completed projects with explicit written client permission
        const showcase = await tx
          .select({
            id: schema.lycanorProjects.id,
            title: schema.lycanorProjects.title,
            publicSummary: schema.lycanorProjects.publicSummary,
            status: schema.lycanorProjects.status,
            updatedAt: schema.lycanorProjects.updatedAt
          })
          .from(schema.lycanorProjects)
          .where(
            and(
              eq(schema.lycanorProjects.status, "completed"),
              eq(schema.lycanorProjects.isShowcasePublic, true),
              eq(schema.lycanorProjects.clientPermissionWritten, true)
            )
          )
          .orderBy(desc(schema.lycanorProjects.updatedAt))
          .limit(20);

        return {
          assignedProjects: myProjects.map((p) => ({
            ...p,
            myRole: membershipMap.get(p.id)?.memberRole ?? (session.user.role === "admin" ? "admin" : "student"),
            myPayoutStatus: membershipMap.get(p.id)?.payoutStatus ?? null
          })),
          showcase
        };
      }
    );

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err, "projects.list_failed");
  }
}
