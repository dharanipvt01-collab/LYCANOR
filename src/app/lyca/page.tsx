import { redirect } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { getServerSession } from "@/lib/auth/guards";
import { LycaClient } from "./LycaClient";

export default async function LycaPage() {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }

  return (
    <>
      <AppNav activeTab="lyca" userRole={session.user.role} userName={session.user.name} />
      <main className="ly-container py-8 space-y-6">
        <header>
          <h1 className="text-2xl font-semibold m-0">Lyca Assistant</h1>
          <p className="text-sm text-[var(--color-text-muted)] mt-1 mb-0">
            Guided roadmap help, concept explanations, and project task breakdowns.
          </p>
        </header>
        <LycaClient />
      </main>
    </>
  );
}
