import Link from "next/link";

export default function NotFoundPage() {
  return (
    <main className="ly-container py-16">
      <div className="ly-card max-w-[560px] mx-auto">
        <p className="text-sm text-[var(--color-text-muted)] m-0">Error 404</p>
        <h1 className="text-2xl font-semibold mt-2 mb-3">
          Page not found
        </h1>
        <p className="text-[var(--color-text-muted)] mb-6">
          The page you requested does not exist or may have moved.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/" className="ly-btn ly-btn-primary">
            Return to home
          </Link>
          <Link href="/services" className="ly-btn ly-btn-secondary">
            View services
          </Link>
        </div>
      </div>
    </main>
  );
}
