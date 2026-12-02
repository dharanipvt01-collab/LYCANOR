import { redirect } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { getServerSession } from "@/lib/auth/guards";
import { HomeClient } from "./HomeClient";

export default async function HomeTabPage() {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }

  return (
    <>
      <AppNav activeTab="home" userRole={session.user.role} userName={session.user.name} />
      <main className="ly-container py-8 space-y-6">
        <header>
          <h1 className="text-2xl font-semibold m-0">Home</h1>
          <p className="text-sm text-[var(--color-text-muted)] mt-1 mb-0">
            Track today&apos;s roadmap step, notifications, messages, and Lycanor updates.
          </p>
        </header>
        <HomeClient />
      </main>
    </>
  );
}
