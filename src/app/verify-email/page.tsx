"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

function VerifyEmailInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const [status, setStatus] = useState<"loading" | "verified" | "error">(
    token ? "loading" : "error"
  );

  useEffect(() => {
    if (!token) {
      return;
    }

    let active = true;
    fetch(`/api/auth/verify-email?token=${encodeURIComponent(token)}`, {
      method: "GET"
    })
      .then((res) => {
        if (!active) return;
        setStatus(res.ok ? "verified" : "error");
      })
      .catch(() => {
        if (!active) return;
        setStatus("error");
      });

    return () => {
      active = false;
    };
  }, [token]);

  if (status === "loading") {
    return <p className="text-[var(--color-text-muted)] m-0">Verifying your email address...</p>;
  }

  if (status === "verified") {
    return (
      <div className="ly-alert-success space-y-3">
        <p className="m-0">Your email address is verified. You can now sign in.</p>
        <Link href="/login" className="ly-btn ly-btn-primary">
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="ly-alert-error space-y-3">
      <p className="m-0">This verification link is invalid or has expired.</p>
      <Link href="/login" className="ly-btn ly-btn-secondary">
        Back to sign in
      </Link>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <main className="ly-container py-12">
      <div className="ly-card max-w-[460px] mx-auto space-y-4">
        <h1 className="text-2xl font-semibold m-0">Email verification</h1>
        <Suspense fallback={<p className="text-[var(--color-text-muted)] m-0">Loading...</p>}>
          <VerifyEmailInner />
        </Suspense>
      </div>
    </main>
  );
}
