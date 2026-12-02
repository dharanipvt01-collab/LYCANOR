import { redirect } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { getServerSession } from "@/lib/auth/guards";
import { ProfileClient } from "./ProfileClient";

export default async function ProfileTabPage() {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }

  return (
    <>
      <AppNav activeTab="profile" userRole={session.user.role} userName={session.user.name} />
      <main className="ly-container py-8 space-y-6">
        <header>
          <h1 className="text-2xl font-semibold m-0">Profile</h1>
          <p className="text-sm text-[var(--color-text-muted)] mt-1 mb-0">
            Maintain your skills, roadmap progress, daily learning logs, final project, and challenge entries.
          </p>
        </header>
        <ProfileClient />
      </main>
    </>
  );
}
