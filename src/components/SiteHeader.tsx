import Link from "next/link";

export function SiteHeader() {
  return (
    <header className="border-b border-[var(--color-border)] bg-[var(--color-surface)]">
      <div className="ly-container flex flex-wrap items-center justify-between gap-4 min-h-16 py-2">
        <Link
          href="/"
          className="text-[var(--color-text)] font-bold tracking-wider text-base"
        >
          LYCANOR
        </Link>

        <nav aria-label="Primary navigation" className="flex flex-wrap items-center gap-5">
          <Link href="/services" className="text-[var(--color-text-muted)] text-[0.9375rem]">
            Services
          </Link>
          <Link href="/request-project" className="text-[var(--color-text-muted)] text-[0.9375rem]">
            Request a project
          </Link>
          <Link href="/login" className="text-[var(--color-text-muted)] text-[0.9375rem]">
            Sign in
          </Link>
          <Link href="/signup" className="ly-btn ly-btn-primary">
            Join as a student
          </Link>
        </nav>
      </div>
    </header>
  );
}
