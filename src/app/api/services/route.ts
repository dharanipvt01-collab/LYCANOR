import { NextResponse } from "next/server";
import { asc, count, eq } from "drizzle-orm";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
import { ensureCatalogSeeded } from "@/lib/domain/bootstrap";
import { handleApiError } from "@/lib/security/http";

export async function GET(): Promise<Response> {
  try {
    await ensureCatalogSeeded();
    const db = getDb();

    const rows = await db
      .select()
      .from(schema.services)
      .where(eq(schema.services.isActive, true))
      .orderBy(asc(schema.services.title));

    const enrollmentCounts = await db
      .select({
        serviceId: schema.serviceEnrollments.serviceId,
        total: count()
      })
      .from(schema.serviceEnrollments)
      .groupBy(schema.serviceEnrollments.serviceId);

    const countMap = new Map(enrollmentCounts.map((r) => [r.serviceId, Number(r.total)]));

    return NextResponse.json({
      services: rows.map((s) => ({
        id: s.id,
        slug: s.slug,
        title: s.title,
        summary: s.summary,
        description: s.description,
        deliverables: s.deliverables,
        enrolledCount: countMap.get(s.id) ?? 0
      }))
    });
  } catch (err) {
    return handleApiError(err, "services.list_failed");
  }
}
