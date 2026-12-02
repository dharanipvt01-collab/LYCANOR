import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="border-t border-[var(--color-border)] bg-[var(--color-surface)] mt-16">
      <div className="ly-container py-8 flex flex-wrap items-center justify-between gap-4 text-sm text-[var(--color-text-muted)]">
        <div>
          <strong className="text-[var(--color-text)]">LYCANOR</strong>
          <span className="ml-2">Learn. Prove. Work. Grow.</span>
        </div>
        <nav aria-label="Footer links" className="flex flex-wrap gap-5">
          <Link href="/services">Services</Link>
          <Link href="/request-project">Request a project</Link>
          <Link href="/privacy">Privacy Policy</Link>
          <Link href="/terms">Terms and Conditions</Link>
        </nav>
      </div>
    </footer>
  );
}
