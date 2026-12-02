import { redirect } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { getServerSession } from "@/lib/auth/guards";
import { AccountClient } from "./AccountClient";

export default async function AccountSettingsPage({
  searchParams
}: {
  searchParams: Promise<{ mfa?: string }>;
}) {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }

  const query = await searchParams;

  return (
    <>
      <AppNav activeTab="account" userRole={session.user.role} userName={session.user.name} />
      <main className="ly-container py-8 space-y-6">
        <header>
          <h1 className="text-2xl font-semibold m-0">Account Settings</h1>
          <p className="text-sm text-[var(--color-text-muted)] mt-1 mb-0">
            Manage security, multi-factor authentication, data export, and account deletion.
          </p>
        </header>
        <AccountClient
          name={session.user.name}
          email={session.user.email}
          role={session.user.role}
          twoFactorEnabledInitial={session.user.twoFactorEnabled}
          mfaPrompted={query.mfa === "required"}
        />
      </main>
    </>
  );
}
