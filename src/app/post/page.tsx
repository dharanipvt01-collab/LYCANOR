import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { AppNav } from "@/components/AppNav";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
import { getServerSession } from "@/lib/auth/guards";
import { ensureCatalogSeeded } from "@/lib/domain/bootstrap";
import { PostClient } from "./PostClient";

export default async function PostTabPage() {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }

  await ensureCatalogSeeded();
  const services = await getDb()
    .select({ id: schema.services.id, title: schema.services.title })
    .from(schema.services)
    .where(eq(schema.services.isActive, true))
    .orderBy(asc(schema.services.title));

  return (
    <>
      <AppNav activeTab="post" userRole={session.user.role} userName={session.user.name} />
      <main className="ly-container py-8 space-y-6">
        <header>
          <h1 className="text-2xl font-semibold m-0">Post</h1>
          <p className="text-sm text-[var(--color-text-muted)] mt-1 mb-0">
            Share enrolled services, completed builds, and skills you practiced.
          </p>
        </header>
        <PostClient services={services} />
      </main>
    </>
  );
}
