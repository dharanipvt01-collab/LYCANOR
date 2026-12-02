import Link from "next/link";
import type { UserRole } from "@/db/schema";

interface AppNavProps {
  activeTab: "home" | "post" | "services" | "profile" | "projects" | "lyca" | "reviewer" | "account";
  userRole: UserRole;
  userName: string;
}

const TABS = [
  { key: "home", label: "Home", href: "/home" },
  { key: "post", label: "Post", href: "/post" },
  { key: "services", label: "Services", href: "/services" },
  { key: "profile", label: "Profile", href: "/profile" },
  { key: "projects", label: "Lycanor Project", href: "/projects" },
  { key: "lyca", label: "Lyca", href: "/lyca" }
] as const;

export function AppNav({ activeTab, userRole, userName }: AppNavProps) {
  return (
    <div className="border-b border-[var(--color-border)] bg-[var(--color-surface-muted)]">
      <div className="ly-container py-3 flex flex-wrap items-center justify-between gap-4">
        <nav aria-label="Workspace tabs" className="flex flex-wrap items-center gap-2">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <Link
                key={tab.key}
                href={tab.href}
                aria-current={isActive ? "page" : undefined}
                className={
                  isActive
                    ? "ly-btn ly-btn-primary text-sm min-h-9 px-3 py-1.5"
                    : "ly-btn ly-btn-secondary text-sm min-h-9 px-3 py-1.5"
                }
              >
                {tab.label}
              </Link>
            );
          })}
          {(userRole === "mentor" || userRole === "admin") && (
            <Link
              href="/reviewer"
              aria-current={activeTab === "reviewer" ? "page" : undefined}
              className={
                activeTab === "reviewer"
                  ? "ly-btn ly-btn-primary text-sm min-h-9 px-3 py-1.5"
                  : "ly-btn ly-btn-secondary text-sm min-h-9 px-3 py-1.5"
              }
            >
              Reviewer
            </Link>
          )}
        </nav>

        <div className="flex items-center gap-4 text-sm">
          <span className="text-[var(--color-text-muted)]">{userName}</span>
          <Link href="/settings/account" className="font-medium">
            Account
          </Link>
        </div>
      </div>
    </div>
  );
}
