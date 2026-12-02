import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, withRlsContext } from "@/db";
import * as schema from "@/db/schema";
import { requireAuth } from "@/lib/auth/guards";
import { handleApiError, parseStrictJson } from "@/lib/security/http";

const UpdateRoadmapStepSchema = z
  .object({
    stepId: z.string().min(1).max(100),
    status: z.enum(["pending", "in_progress", "completed"])
  })
  .strict();

export async function PATCH(request: Request): Promise<Response> {
  try {
    const session = await requireAuth(undefined, request.headers);
    const parsed = await parseStrictJson(request, UpdateRoadmapStepSchema);
    if (!parsed.ok) return parsed.response;

    const db = getDb();
    const [step] = await db
      .select()
      .from(schema.roadmapSteps)
      .where(eq(schema.roadmapSteps.id, parsed.data.stepId))
      .limit(1);

    if (!step) {
      return NextResponse.json({ error: "Roadmap step not found" }, { status: 404 });
    }

    await withRlsContext({ userId: session.user.id, role: session.user.role }, async (tx) => {
      await tx
        .insert(schema.userRoadmapProgress)
        .values({
          id: crypto.randomUUID(),
          userId: session.user.id,
          roadmapId: step.roadmapId,
          stepId: step.id,
          status: parsed.data.status,
          completedAt: parsed.data.status === "completed" ? new Date() : null
        })
        .onConflictDoUpdate({
          target: [schema.userRoadmapProgress.userId, schema.userRoadmapProgress.stepId],
          set: {
            status: parsed.data.status,
            completedAt: parsed.data.status === "completed" ? new Date() : null
          }
        });
    });

    if (parsed.data.status === "completed") {
      await db.insert(schema.activityEvents).values({
        id: crypto.randomUUID(),
        actorId: session.user.id,
        eventType: "roadmap_step_completed",
        summary: `${session.user.name} completed roadmap step: ${step.title}`,
        visibility: "global"
      });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err, "profile.roadmap_update_failed");
  }
}
