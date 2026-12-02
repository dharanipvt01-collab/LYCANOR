"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [requiresTwoFactor, setRequiresTwoFactor] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handlePasswordSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
      });
      const data = (await response.json().catch(() => ({}))) as {
        twoFactorRedirect?: boolean;
        message?: string;
        code?: string;
      };

      if (!response.ok) {
        setError("Invalid email or password, or your email address is not verified yet.");
        return;
      }

      if (data.twoFactorRedirect) {
        setRequiresTwoFactor(true);
        setPassword("");
        return;
      }

      router.push("/home");
      router.refresh();
    } catch {
      setError("Network error while signing in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTotpVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/two-factor/verify-totp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: totpCode.trim(), trustDevice: false })
      });

      if (!response.ok) {
        setError("Invalid or expired authentication code.");
        return;
      }

      router.push("/home");
      router.refresh();
    } catch {
      setError("Unable to verify authentication code. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="ly-container py-12">
      <div className="ly-card max-w-[440px] mx-auto">
        <h1 className="text-2xl font-semibold m-0">
          {requiresTwoFactor ? "Two-factor verification" : "Sign in to LYCANOR"}
        </h1>
        <p className="text-sm text-[var(--color-text-muted)] mt-2 mb-6">
          {requiresTwoFactor
            ? "Enter the 6-digit code from your authenticator app."
            : "Access your roadmap, posts, and assigned Lycanor projects."}
        </p>

        {error && (
          <div role="alert" className="ly-alert-error mb-4">
            {error}
          </div>
        )}

        {requiresTwoFactor ? (
          <form onSubmit={handleTotpVerify} className="space-y-4">
            <div>
              <label htmlFor="totp-code" className="ly-label">
                Authenticator code
              </label>
              <input
                id="totp-code"
                name="code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                maxLength={10}
                className="ly-input"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
              />
            </div>
            <button type="submit" disabled={submitting} className="ly-btn ly-btn-primary w-full">
              {submitting ? "Verifying..." : "Verify code"}
            </button>
          </form>
        ) : (
          <form onSubmit={handlePasswordSignIn} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="ly-label">
                Email address
              </label>
              <input
                id="login-email"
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
              <label htmlFor="login-password" className="ly-label">
                Password
              </label>
              <input
                id="login-password"
                name="password"
                type="password"
                required
                autoComplete="current-password"
                className="ly-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <button type="submit" disabled={submitting} className="ly-btn ly-btn-primary w-full">
              {submitting ? "Signing in..." : "Sign in"}
            </button>
          </form>
        )}

        <div className="flex flex-wrap justify-between gap-2 text-sm text-[var(--color-text-muted)] mt-6">
          <Link href="/forgot-password">Forgot password?</Link>
          <Link href="/signup">Create account</Link>
        </div>
      </div>
    </main>
  );
}
