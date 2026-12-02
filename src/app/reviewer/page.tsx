import { redirect } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { getServerSession } from "@/lib/auth/guards";
import { ReviewerClient } from "./ReviewerClient";

export default async function ReviewerPage() {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }
  if (session.user.role !== "mentor" && session.user.role !== "admin") {
    redirect("/home");
  }

  return (
    <>
      <AppNav activeTab="reviewer" userRole={session.user.role} userName={session.user.name} />
      <main className="ly-container py-8 space-y-6">
        <header>
          <h1 className="text-2xl font-semibold m-0">Mentor and Reviewer Queue</h1>
          <p className="text-sm text-[var(--color-text-muted)] mt-1 mb-0">
            Review project deliverables and verify student skills.
          </p>
        </header>
        <ReviewerClient />
      </main>
    </>
  );
}
