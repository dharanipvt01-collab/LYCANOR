"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function EnrollButton({ slug, alreadyEnrolled }: { slug: string; alreadyEnrolled: boolean }) {
  const router = useRouter();
  const [enrolled, setEnrolled] = useState(alreadyEnrolled);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleEnroll() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/services/${encodeURIComponent(slug)}/enroll`, {
        method: "POST"
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setError(json.error ?? "Unable to enroll.");
        return;
      }
      setEnrolled(true);
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={handleEnroll}
        disabled={enrolled || loading}
        className="ly-btn ly-btn-primary"
      >
        {enrolled ? "Enrolled in track" : loading ? "Enrolling..." : "Enroll in learning track"}
      </button>
      {error && <p className="text-sm text-[var(--color-danger)] m-0">{error}</p>}
    </div>
  );
}
