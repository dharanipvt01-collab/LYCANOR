import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, withRlsContext } from "@/db";
import * as schema from "@/db/schema";
import { requireAuth } from "@/lib/auth/guards";
import { handleApiError, parseStrictJson } from "@/lib/security/http";
import { sanitizePlainText } from "@/lib/security/sanitize";

const ReviewSubmissionSchema = z
  .object({
    decision: z.enum(["approved", "changes_requested"]),
    feedback: z.string().trim().min(5, "Provide clear reviewer feedback").max(2000)
  })
  .strict();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const session = await requireAuth(["mentor", "admin"], request.headers);
    const parsed = await parseStrictJson(request, ReviewSubmissionSchema);
    if (!parsed.ok) return parsed.response;

    const { id: submissionId } = await context.params;
    const db = getDb();

    const [submission] = await db
      .select({
        id: schema.taskSubmissions.id,
        taskId: schema.taskSubmissions.taskId,
        submittedBy: schema.taskSubmissions.submittedBy,
        projectId: schema.projectTasks.projectId,
        taskTitle: schema.projectTasks.title
      })
      .from(schema.taskSubmissions)
      .innerJoin(schema.projectTasks, eq(schema.projectTasks.id, schema.taskSubmissions.taskId))
      .where(eq(schema.taskSubmissions.id, submissionId))
      .limit(1);

    if (!submission) {
      return NextResponse.json({ error: "Submission not found" }, { status: 404 });
    }

    if (session.user.role !== "admin") {
      const [reviewerMember] = await db
        .select({ id: schema.projectMembers.id })
        .from(schema.projectMembers)
        .where(
          and(
            eq(schema.projectMembers.projectId, submission.projectId),
            eq(schema.projectMembers.userId, session.user.id),
            eq(schema.projectMembers.memberRole, "reviewer")
          )
        )
        .limit(1);

      if (!reviewerMember) {
        return NextResponse.json({ error: "Not assigned as reviewer for this project" }, { status: 403 });
      }
    }

    const cleanFeedback = sanitizePlainText(parsed.data.feedback);
    if (cleanFeedback.length < 5) {
      return NextResponse.json({ error: "Valid feedback text is required" }, { status: 400 });
    }

    const reviewId = crypto.randomUUID();
    await db.insert(schema.submissionReviews).values({
      id: reviewId,
      submissionId: submission.id,
      reviewerId: session.user.id,
      decision: parsed.data.decision,
      feedback: cleanFeedback
    });

    await db
      .update(schema.projectTasks)
      .set({ status: parsed.data.decision, updatedAt: new Date() })
      .where(eq(schema.projectTasks.id, submission.taskId));

    await withRlsContext(
      { userId: session.user.id, role: session.user.role, context: "system_notify" },
      async (tx) => {
        await tx.insert(schema.notifications).values({
          id: crypto.randomUUID(),
          userId: submission.submittedBy,
          type: "review",
          title: `Review ${parsed.data.decision === "approved" ? "approved" : "requested changes"}: ${submission.taskTitle}`,
          body: cleanFeedback.slice(0, 140),
          linkPath: `/projects/${submission.projectId}`
        });
      }
    );

    return NextResponse.json({ id: reviewId, ok: true }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "reviewer.submit_review_failed");
  }
}
