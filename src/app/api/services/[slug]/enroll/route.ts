import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, withRlsContext } from "@/db";
import * as schema from "@/db/schema";
import { requireAuth } from "@/lib/auth/guards";
import { ensureCatalogSeeded } from "@/lib/domain/bootstrap";
import { handleApiError } from "@/lib/security/http";

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
): Promise<Response> {
  try {
    const session = await requireAuth(undefined, request.headers);
    await ensureCatalogSeeded();
    const { slug } = await context.params;
    const db = getDb();

    const [service] = await db
      .select()
      .from(schema.services)
      .where(and(eq(schema.services.slug, slug), eq(schema.services.isActive, true)))
      .limit(1);

    if (!service) {
      return NextResponse.json({ error: "Service not found" }, { status: 404 });
    }

    await db
      .insert(schema.serviceEnrollments)
      .values({
        id: crypto.randomUUID(),
        serviceId: service.id,
        userId: session.user.id,
        status: "enrolled"
      })
      .onConflictDoNothing();

    await db
      .update(schema.profiles)
      .set({ primaryServiceId: service.id, updatedAt: new Date() })
      .where(eq(schema.profiles.userId, session.user.id));

    const [roadmap] = await db
      .select()
      .from(schema.roadmaps)
      .where(and(eq(schema.roadmaps.serviceId, service.id), eq(schema.roadmaps.isPublished, true)))
      .limit(1);

    if (roadmap) {
      const steps = await db
        .select()
        .from(schema.roadmapSteps)
        .where(eq(schema.roadmapSteps.roadmapId, roadmap.id));

      await withRlsContext({ userId: session.user.id, role: session.user.role }, async (tx) => {
        for (const step of steps) {
          await tx
            .insert(schema.userRoadmapProgress)
            .values({
              id: crypto.randomUUID(),
              userId: session.user.id,
              roadmapId: roadmap.id,
              stepId: step.id,
              status: "pending"
            })
            .onConflictDoNothing();
        }
      });
    }

    await db.insert(schema.activityEvents).values({
      id: crypto.randomUUID(),
      actorId: session.user.id,
      eventType: "service_enrolled",
      summary: `${session.user.name} enrolled in ${service.title}`,
      visibility: "global"
    });

    return NextResponse.json({ ok: true, serviceId: service.id }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "services.enroll_failed");
  }
}
