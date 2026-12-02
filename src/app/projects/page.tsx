import { redirect } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { getServerSession } from "@/lib/auth/guards";
import { ProjectsClient } from "./ProjectsClient";

export default async function ProjectsTabPage() {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }

  return (
    <>
      <AppNav activeTab="projects" userRole={session.user.role} userName={session.user.name} />
      <main className="ly-container py-8 space-y-6">
        <header>
          <h1 className="text-2xl font-semibold m-0">Lycanor Project</h1>
          <p className="text-sm text-[var(--color-text-muted)] mt-1 mb-0">
            Assigned client delivery workspaces and permitted completed showcase summaries.
          </p>
        </header>
        <ProjectsClient />
      </main>
    </>
  );
}
