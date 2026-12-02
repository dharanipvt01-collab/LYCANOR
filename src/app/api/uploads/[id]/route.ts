import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
import { requireAuth } from "@/lib/auth/guards";
import { handleApiError } from "@/lib/security/http";
import { getPrivateUploadAccess } from "@/lib/storage";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const session = await requireAuth(undefined, request.headers);
    const { id } = await context.params;
    const db = getDb();

    const [fileRow] = await db
      .select()
      .from(schema.uploadedFiles)
      .where(eq(schema.uploadedFiles.id, id))
      .limit(1);

    if (!fileRow) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    if (fileRow.purpose === "task_submission" && session.user.role !== "admin") {
      if (fileRow.ownerId !== session.user.id) {
        const [submission] = await db
          .select({ projectId: schema.projectTasks.projectId })
          .from(schema.taskSubmissions)
          .innerJoin(schema.projectTasks, eq(schema.taskSubmissions.taskId, schema.projectTasks.id))
          .where(eq(schema.taskSubmissions.artifactFileId, fileRow.id))
          .limit(1);

        if (!submission) {
          return NextResponse.json({ error: "Access denied" }, { status: 403 });
        }

        const [membership] = await db
          .select({ id: schema.projectMembers.id })
          .from(schema.projectMembers)
          .where(
            and(
              eq(schema.projectMembers.projectId, submission.projectId),
              eq(schema.projectMembers.userId, session.user.id)
            )
          )
          .limit(1);

        if (!membership) {
          return NextResponse.json({ error: "Access denied" }, { status: 403 });
        }
      }
    }

    const asAttachment = fileRow.purpose === "task_submission";
    const access = await getPrivateUploadAccess({
      storageKey: fileRow.storageKey,
      mimeType: fileRow.mimeType,
      asAttachment
    });

    if (access.mode === "redirect") {
      return NextResponse.redirect(access.url, {
        status: 307,
        headers: { "Cache-Control": "private, no-store" }
      });
    }

    return new NextResponse(new Uint8Array(access.buffer), {
      status: 200,
      headers: {
        "Content-Type": fileRow.mimeType,
        "Content-Disposition": asAttachment ? "attachment" : "inline",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store"
      }
    });
  } catch (err) {
    return handleApiError(err, "uploads.get_failed");
  }
}
