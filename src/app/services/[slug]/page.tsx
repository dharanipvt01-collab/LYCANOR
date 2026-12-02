import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { AppNav } from "@/components/AppNav";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
import { getServerSession } from "@/lib/auth/guards";
import { ensureCatalogSeeded } from "@/lib/domain/bootstrap";
import { EnrollButton } from "./EnrollButton";

export default async function ServiceDetailPage({
  params
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  await ensureCatalogSeeded();
  const db = getDb();
  const session = await getServerSession();

  const [service] = await db
    .select()
    .from(schema.services)
    .where(and(eq(schema.services.slug, slug), eq(schema.services.isActive, true)))
    .limit(1);

  if (!service) {
    notFound();
  }

  const [roadmap] = await db
    .select()
    .from(schema.roadmaps)
    .where(and(eq(schema.roadmaps.serviceId, service.id), eq(schema.roadmaps.isPublished, true)))
    .limit(1);

  const steps = roadmap
    ? await db
        .select()
        .from(schema.roadmapSteps)
        .where(eq(schema.roadmapSteps.roadmapId, roadmap.id))
        .orderBy(asc(schema.roadmapSteps.orderIndex))
    : [];

  let alreadyEnrolled = false;
  if (session) {
    const [enrollment] = await db
      .select({ id: schema.serviceEnrollments.id })
      .from(schema.serviceEnrollments)
      .where(
        and(
          eq(schema.serviceEnrollments.serviceId, service.id),
          eq(schema.serviceEnrollments.userId, session.user.id)
        )
      )
      .limit(1);
    alreadyEnrolled = Boolean(enrollment);
  }

  return (
    <>
      {session && <AppNav activeTab="services" userRole={session.user.role} userName={session.user.name} />}
      <main className="ly-container py-10 space-y-6">
        <div>
          <Link href="/services" className="text-sm">
            Back to services
          </Link>
        </div>

        <article className="ly-card space-y-4">
          <h1 className="text-2xl font-semibold m-0">{service.title}</h1>
          <p className="text-[var(--color-text-muted)] m-0">{service.description}</p>

          <div className="p-4 rounded-[var(--radius-sm)] bg-[var(--color-surface-muted)] border border-[var(--color-border)]">
            <h2 className="text-sm font-semibold m-0 mb-1">Agency deliverables</h2>
            <p className="text-sm text-[var(--color-text-muted)] m-0">{service.deliverables}</p>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-2">
            {session ? (
              <EnrollButton slug={service.slug} alreadyEnrolled={alreadyEnrolled} />
            ) : (
              <Link href="/signup" className="ly-btn ly-btn-primary">
                Join to enroll in track
              </Link>
            )}
            <Link href="/request-project" className="ly-btn ly-btn-secondary">
              Request a project in {service.title}
            </Link>
          </div>
        </article>

        {roadmap && (
          <section className="ly-card space-y-3">
            <h2 className="text-lg font-semibold m-0">{roadmap.title}</h2>
            <p className="text-sm text-[var(--color-text-muted)] m-0">{roadmap.description}</p>
            <ol className="pl-5 space-y-2 m-0 text-sm">
              {steps.map((step) => (
                <li key={step.id}>
                  <strong>{step.title}</strong> ({step.estimatedMinutes} min) -{" "}
                  <span className="text-[var(--color-text-muted)]">{step.description}</span>
                </li>
              ))}
            </ol>
          </section>
        )}
      </main>
    </>
  );
}
