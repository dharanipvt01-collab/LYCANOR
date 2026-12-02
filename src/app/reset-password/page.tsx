"use client";

import { FormEvent, Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

function ResetPasswordInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [newPassword, setNewPassword] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!token) {
      setError("Reset token is missing or invalid.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          newPassword,
          token
        })
      });
      if (!response.ok) {
        setError("Reset link is invalid or expired. Request a new password reset.");
        return;
      }
      setDone(true);
      setNewPassword("");
    } catch {
      setError("Network error while resetting password.");
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <div role="status" className="ly-alert-success space-y-3">
        <p className="m-0">Your password has been updated and prior sessions have been signed out.</p>
        <Link href="/login" className="ly-btn ly-btn-primary">
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div role="alert" className="ly-alert-error">
          {error}
        </div>
      )}
      <div>
        <label htmlFor="new-password" className="ly-label">
          New password (minimum 12 characters)
        </label>
        <input
          id="new-password"
          name="newPassword"
          type="password"
          required
          minLength={12}
          maxLength={128}
          autoComplete="new-password"
          className="ly-input"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
        />
      </div>
      <button type="submit" disabled={submitting} className="ly-btn ly-btn-primary w-full">
        {submitting ? "Updating password..." : "Update password"}
      </button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <main className="ly-container py-12">
      <div className="ly-card max-w-[440px] mx-auto space-y-4">
        <h1 className="text-2xl font-semibold m-0">Choose a new password</h1>
        <Suspense fallback={<p className="text-[var(--color-text-muted)] m-0">Loading...</p>}>
          <ResetPasswordInner />
        </Suspense>
      </div>
    </main>
  );
}
