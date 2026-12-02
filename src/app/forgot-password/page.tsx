"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/request-password-reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          redirectTo: "/reset-password"
        })
      });
      if (response.status === 429) {
        setError("Too many reset requests. Please wait a few minutes.");
        return;
      }
      setSubmitted(true);
    } catch {
      setError("Network error while requesting password reset.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="ly-container py-12">
      <div className="ly-card max-w-[440px] mx-auto">
        <h1 className="text-2xl font-semibold m-0">Reset your password</h1>
        <p className="text-sm text-[var(--color-text-muted)] mt-2 mb-6">
          Enter the email linked to your account to receive a single-use reset link.
        </p>

        {error && (
          <div role="alert" className="ly-alert-error mb-4">
            {error}
          </div>
        )}

        {submitted ? (
          <div role="status" className="ly-alert-success">
            If an account exists for that email address, a reset link has been sent.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="reset-email" className="ly-label">
                Email address
              </label>
              <input
                id="reset-email"
                name="email"
                type="email"
                required
                autoComplete="email"
                className="ly-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <button type="submit" disabled={submitting} className="ly-btn ly-btn-primary w-full">
              {submitting ? "Sending link..." : "Send reset link"}
            </button>
          </form>
        )}

        <p className="text-sm text-[var(--color-text-muted)] mt-6 mb-0">
          <Link href="/login">Back to sign in</Link>
        </p>
      </div>
    </main>
  );
}
