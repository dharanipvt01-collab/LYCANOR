import Link from "next/link";
import { asc, count, eq } from "drizzle-orm";
import { AppNav } from "@/components/AppNav";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
import { getServerSession } from "@/lib/auth/guards";
import { ensureCatalogSeeded } from "@/lib/domain/bootstrap";

export default async function ServicesCatalogPage() {
  const session = await getServerSession();
  await ensureCatalogSeeded();
  const db = getDb();

  const serviceRows = await db
    .select()
    .from(schema.services)
    .where(eq(schema.services.isActive, true))
    .orderBy(asc(schema.services.title));

  const enrollCounts = await db
    .select({ serviceId: schema.serviceEnrollments.serviceId, total: count() })
    .from(schema.serviceEnrollments)
    .groupBy(schema.serviceEnrollments.serviceId);
  const countMap = new Map(enrollCounts.map((e) => [e.serviceId, Number(e.total)]));

  return (
    <>
      {session && <AppNav activeTab="services" userRole={session.user.role} userName={session.user.name} />}
      <main className="ly-container py-10 space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold m-0">Lycanor Services</h1>
            <p className="text-sm text-[var(--color-text-muted)] mt-1 mb-0">
              Agency service tracks delivered by staff-vetted student teams under mentor review.
            </p>
          </div>
          <Link href="/request-project" className="ly-btn ly-btn-primary">
            Request a project
          </Link>
        </header>

        {serviceRows.length === 0 ? (
          <div className="ly-card">
            <p className="m-0 text-[var(--color-text-muted)]">No active services are published right now.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {serviceRows.map((svc) => {
              const enrolledTotal = countMap.get(svc.id) ?? 0;
              return (
                <article key={svc.id} className="ly-card flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-lg font-semibold m-0">{svc.title}</h2>
                      {enrolledTotal > 0 && (
                        <span className="text-xs px-2 py-1 rounded-[var(--radius-sm)] bg-[var(--color-surface-muted)] text-[var(--color-text-muted)]">
                          {enrolledTotal} enrolled
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-[var(--color-text-muted)] mt-2 mb-0">{svc.summary}</p>
                  </div>
                  <div>
                    <Link href={`/services/${svc.slug}`} className="ly-btn ly-btn-secondary">
                      View service details
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </>
  );
}
