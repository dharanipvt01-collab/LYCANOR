import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, withRlsContext } from "@/db";
import * as schema from "@/db/schema";
import { requireAuth } from "@/lib/auth/guards";
import { handleApiError, parseStrictJson } from "@/lib/security/http";
import { enforceRateLimit, extractClientIpHash } from "@/lib/security/rate-limit";
import { sanitizePlainText } from "@/lib/security/sanitize";

const SubmitTaskSchema = z
  .object({
    summary: z.string().trim().min(10, "Provide a summary of your deliverable").max(2000),
    artifactFileId: z.string().min(1).max(100).optional().nullable()
  })
  .strict();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; taskId: string }> }
): Promise<Response> {
  try {
    const session = await requireAuth(undefined, request.headers);
    const ipHash = extractClientIpHash(request);

    const limit = await enforceRateLimit(`submit:${session.user.id}:${ipHash}`, {
      windowSeconds: 300,
      max: 15
    });
    if (!limit.ok) return limit.response;

    const parsed = await parseStrictJson(request, SubmitTaskSchema);
    if (!parsed.ok) return parsed.response;

    const { id: projectId, taskId } = await context.params;
    const db = getDb();

    // Verify user is an assigned member of this project
    const [membership] = await db
      .select()
      .from(schema.projectMembers)
      .where(
        and(
          eq(schema.projectMembers.projectId, projectId),
          eq(schema.projectMembers.userId, session.user.id)
        )
      )
      .limit(1);

    if (!membership && session.user.role !== "admin") {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }

    const [task] = await db
      .select()
      .from(schema.projectTasks)
      .where(and(eq(schema.projectTasks.id, taskId), eq(schema.projectTasks.projectId, projectId)))
      .limit(1);

    if (!task) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 });
    }

    if (task.assigneeId && task.assigneeId !== session.user.id && session.user.role !== "admin") {
      return NextResponse.json({ error: "Only the assigned student can submit this task" }, { status: 403 });
    }

    if (parsed.data.artifactFileId) {
      const [file] = await db
        .select()
        .from(schema.uploadedFiles)
        .where(
          and(
            eq(schema.uploadedFiles.id, parsed.data.artifactFileId),
            eq(schema.uploadedFiles.ownerId, session.user.id),
            eq(schema.uploadedFiles.purpose, "task_submission")
          )
        )
        .limit(1);
      if (!file) {
        return NextResponse.json({ error: "Invalid submission artifact file" }, { status: 400 });
      }
    }

    const cleanSummary = sanitizePlainText(parsed.data.summary);
    if (cleanSummary.length < 10) {
      return NextResponse.json({ error: "Submission summary must contain valid text" }, { status: 400 });
    }

    const submissionId = crypto.randomUUID();
    await db.insert(schema.taskSubmissions).values({
      id: submissionId,
      taskId: task.id,
      submittedBy: session.user.id,
      summary: cleanSummary,
      artifactFileId: parsed.data.artifactFileId ?? null
    });

    await db
      .update(schema.projectTasks)
      .set({ status: "submitted", updatedAt: new Date() })
      .where(eq(schema.projectTasks.id, task.id));

    const reviewers = await db
      .select({ userId: schema.projectMembers.userId })
      .from(schema.projectMembers)
      .where(
        and(
          eq(schema.projectMembers.projectId, projectId),
          eq(schema.projectMembers.memberRole, "reviewer")
        )
      );

    await withRlsContext(
      { userId: session.user.id, role: session.user.role, context: "system_notify" },
      async (tx) => {
        for (const rev of reviewers) {
          await tx.insert(schema.notifications).values({
            id: crypto.randomUUID(),
            userId: rev.userId,
            type: "submission",
            title: `Deliverable submitted: ${task.title}`,
            body: cleanSummary.slice(0, 140),
            linkPath: "/reviewer"
          });
        }
      }
    );

    return NextResponse.json({ id: submissionId, ok: true }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "projects.task_submit_failed");
  }
}
