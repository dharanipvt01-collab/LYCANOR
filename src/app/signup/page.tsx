"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";

export default function SignupPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [dob, setDob] = useState("");
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          password,
          dob,
          consentAccepted
        })
      });
      const data = (await response.json()) as { error?: string; message?: string };
      if (!response.ok) {
        setError(data.error ?? "Unable to complete sign-up.");
        return;
      }
      setSuccessMessage(
        data.message ?? "Check your email for a verification link to activate your account."
      );
      setPassword("");
    } catch {
      setError("Network error while creating your account. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="ly-container py-12">
      <div className="ly-card max-w-[480px] mx-auto">
        <h1 className="text-2xl font-semibold m-0">Create your LYCANOR account</h1>
        <p className="text-sm text-[var(--color-text-muted)] mt-2 mb-6">
          LYCANOR is open to learners aged 18 and older.
        </p>

        {error && (
          <div role="alert" className="ly-alert-error mb-4">
            {error}
          </div>
        )}

        {successMessage ? (
          <div role="status" className="ly-alert-success space-y-3">
            <p className="m-0">{successMessage}</p>
            <p className="m-0 text-sm">
              Already verified? <Link href="/login">Sign in to LYCANOR</Link>
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="signup-name" className="ly-label">
                Full name
              </label>
              <input
                id="signup-name"
                name="name"
                type="text"
                required
                minLength={2}
                maxLength={100}
                autoComplete="name"
                className="ly-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="signup-email" className="ly-label">
                Email address
              </label>
              <input
                id="signup-email"
                name="email"
                type="email"
                required
                autoComplete="email"
                className="ly-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="signup-dob" className="ly-label">
                Date of birth (must be 18 or older)
              </label>
              <input
                id="signup-dob"
                name="dob"
                type="date"
                required
                className="ly-input"
                value={dob}
                onChange={(e) => setDob(e.target.value)}
              />
              <p className="text-xs text-[var(--color-text-muted)] mt-1 mb-0">
                Used only to confirm 18+ eligibility before creating an account.
              </p>
            </div>

            <div>
              <label htmlFor="signup-password" className="ly-label">
                Password (minimum 12 characters)
              </label>
              <input
                id="signup-password"
                name="password"
                type="password"
                required
                minLength={12}
                maxLength={128}
                autoComplete="new-password"
                className="ly-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--color-surface-muted)] border border-[var(--color-border)]">
              <label className="flex items-start gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  required
                  checked={consentAccepted}
                  onChange={(e) => setConsentAccepted(e.target.checked)}
                  className="mt-1"
                />
                <span className="text-[var(--color-text-muted)]">
                  I agree to LYCANOR processing my account details, learning logs, skills, and project submissions for authentication, roadmap tracking, team selection, and safety moderation, under the{" "}
                  <Link href="/privacy">Privacy Policy</Link> and{" "}
                  <Link href="/terms">Terms and Conditions</Link>.
                </span>
              </label>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="ly-btn ly-btn-primary w-full"
            >
              {submitting ? "Creating account..." : "Create account"}
            </button>
          </form>
        )}

        <p className="text-sm text-[var(--color-text-muted)] mt-6 mb-0">
          Already have an account? <Link href="/login">Sign in</Link>
        </p>
      </div>
    </main>
  );
}
