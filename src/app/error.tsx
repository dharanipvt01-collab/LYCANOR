"use client";

import Link from "next/link";

export default function ErrorPage({
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="ly-container py-16">
      <div className="ly-card max-w-[560px] mx-auto">
        <p className="text-sm text-[var(--color-text-muted)] m-0">Error 500</p>
        <h1 className="text-2xl font-semibold mt-2 mb-3">
          Something went wrong
        </h1>
        <p className="text-[var(--color-text-muted)] mb-6">
          An unexpected error occurred while loading this page. Please try again.
        </p>
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={() => reset()} className="ly-btn ly-btn-primary">
            Try again
          </button>
          <Link href="/" className="ly-btn ly-btn-secondary">
            Return to home
          </Link>
        </div>
      </div>
    </main>
  );
}
