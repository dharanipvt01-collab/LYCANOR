import Link from "next/link";
import { redirect } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { getServerSession } from "@/lib/auth/guards";
import { ProjectDetailClient } from "./ProjectDetailClient";

export default async function ProjectDetailPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }

  const { id } = await params;

  return (
    <>
      <AppNav activeTab="projects" userRole={session.user.role} userName={session.user.name} />
      <main className="ly-container py-8 space-y-6">
        <div>
          <Link href="/projects" className="text-sm">
            Back to Lycanor Project
          </Link>
        </div>
        <ProjectDetailClient projectId={id} />
      </main>
    </>
  );
}
