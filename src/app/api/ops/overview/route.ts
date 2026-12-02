import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb, withRlsContext } from "@/db";
import * as schema from "@/db/schema";
import { requireAdminWithMfa } from "@/lib/auth/guards";
import { handleApiError } from "@/lib/security/http";

export async function GET(request: Request): Promise<Response> {
  try {
    const session = await requireAdminWithMfa(request.headers);
    const db = getDb();

    const rlsOverview = await withRlsContext(
      { userId: session.user.id, role: session.user.role },
      async (tx) => {
        const requests = await tx
          .select()
          .from(schema.clientRequests)
          .orderBy(desc(schema.clientRequests.createdAt))
          .limit(50);

        const projects = await tx
          .select()
          .from(schema.lycanorProjects)
          .orderBy(desc(schema.lycanorProjects.createdAt))
          .limit(50);

        const members = await tx.select().from(schema.projectMembers);
        const digests = await tx
          .select()
          .from(schema.clientDigests)
          .orderBy(desc(schema.clientDigests.createdAt))
          .limit(50);

        const auditLogs = await tx
          .select()
          .from(schema.adminAuditLogs)
          .orderBy(desc(schema.adminAuditLogs.createdAt))
          .limit(40);

        return { requests, projects, members, digests, auditLogs };
      }
    );

    const users = await db
      .select({
        id: schema.user.id,
        name: schema.user.name,
        email: schema.user.email,
        role: schema.user.role,
        status: schema.user.status
      })
      .from(schema.user)
      .where(eq(schema.user.status, "active"))
      .limit(100);

    const services = await db.select().from(schema.services);
    const challenges = await db.select().from(schema.challenges).orderBy(desc(schema.challenges.startsAt));

    const reports = await db
      .select({
        id: schema.postReports.id,
        postId: schema.postReports.postId,
        reason: schema.postReports.reason,
        status: schema.postReports.status,
        postTitle: schema.posts.title,
        postStatus: schema.posts.status,
        createdAt: schema.postReports.createdAt
      })
      .from(schema.postReports)
      .innerJoin(schema.posts, eq(schema.posts.id, schema.postReports.postId))
      .orderBy(desc(schema.postReports.createdAt))
      .limit(40);

    return NextResponse.json({
      ...rlsOverview,
      users,
      services,
      challenges,
      reports
    });
  } catch (err) {
    return handleApiError(err, "ops.overview_failed");
  }
}
