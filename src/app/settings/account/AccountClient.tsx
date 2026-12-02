"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, LogOut, Shield, Trash2 } from "lucide-react";

interface AccountClientProps {
  name: string;
  email: string;
  role: string;
  twoFactorEnabledInitial: boolean;
  mfaPrompted: boolean;
}

export function AccountClient({
  name,
  email,
  role,
  twoFactorEnabledInitial,
  mfaPrompted
}: AccountClientProps) {
  const router = useRouter();
  const [mfaEnabled, setMfaEnabled] = useState(twoFactorEnabledInitial);
  const [mfaPassword, setMfaPassword] = useState("");
  const [totpUri, setTotpUri] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [verifyCode, setVerifyCode] = useState("");

  const [deletePassword, setDeletePassword] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  async function handleEnableMfa(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setStatusMessage(null);

    const res = await fetch("/api/auth/two-factor/enable", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: mfaPassword, method: "totp" })
    });
    const json = (await res.json().catch(() => ({}))) as {
      totpURI?: string;
      backupCodes?: string[];
      message?: string;
    };

    if (!res.ok || !json.totpURI) {
      setError(json.message ?? "Could not initiate two-factor setup. Verify your password.");
      return;
    }

    setTotpUri(json.totpURI);
    setBackupCodes(json.backupCodes ?? []);
    setMfaPassword("");
  }

  async function handleVerifyTotp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const res = await fetch("/api/auth/two-factor/verify-totp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: verifyCode.trim(), trustDevice: false })
    });
    if (!res.ok) {
      setError("Invalid authenticator code. Please check your device time and try again.");
      return;
    }
    setMfaEnabled(true);
    setTotpUri(null);
    setVerifyCode("");
    setStatusMessage("Two-factor authentication is now active.");
    router.refresh();
  }

  async function handleSignOut() {
    await fetch("/api/auth/sign-out", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  async function handleDeleteAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const res = await fetch("/api/account/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: deletePassword, confirmText })
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setError(json.error ?? "Unable to delete account.");
      return;
    }
    router.push("/");
    router.refresh();
  }

  const parsedSecret = totpUri ? new URL(totpUri).searchParams.get("secret") : null;

  return (
    <div className="space-y-6 max-w-[720px]">
      {mfaPrompted && !mfaEnabled && (
        <div role="alert" className="ly-alert-error">
          Staff accounts must enable two-factor authentication (TOTP) before accessing staff tools.
        </div>
      )}
      {error && (
        <div role="alert" className="ly-alert-error">
          {error}
        </div>
      )}
      {statusMessage && (
        <div role="status" className="ly-alert-success">
          {statusMessage}
        </div>
      )}

      <section className="ly-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold m-0">Account details</h2>
            <p className="text-sm text-[var(--color-text-muted)] mt-1 mb-0">
              {name} ({email}) | Role: {role}
            </p>
          </div>
          <button type="button" onClick={handleSignOut} className="ly-btn ly-btn-secondary">
            <LogOut size={16} aria-hidden="true" />
            Sign out
          </button>
        </div>
      </section>

      <section className="ly-card space-y-4">
        <div className="flex items-center gap-2">
          <Shield size={18} color="#0F5E4E" aria-hidden="true" />
          <h2 className="text-lg font-semibold m-0">Two-factor authentication (TOTP)</h2>
        </div>

        {mfaEnabled ? (
          <p className="text-sm text-[var(--color-accent)] m-0">
            Two-factor authentication is enabled on your account.
          </p>
        ) : totpUri ? (
          <div className="space-y-4">
            <p className="text-sm text-[var(--color-text-muted)] m-0">
              Add this setup key to your authenticator app, save your recovery codes offline, then enter a 6-digit code to finish setup.
            </p>
            {parsedSecret && (
              <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--color-surface-muted)] font-mono text-sm break-all">
                Secret: {parsedSecret}
              </div>
            )}
            <details className="text-xs text-[var(--color-text-muted)]">
              <summary className="cursor-pointer">Show full otpauth URI</summary>
              <p className="font-mono break-all mt-2 mb-0">{totpUri}</p>
            </details>
            {backupCodes.length > 0 && (
              <div className="p-3 rounded-[var(--radius-sm)] border border-[var(--color-border)] text-xs space-y-1">
                <strong>Recovery backup codes (store safely):</strong>
                <div className="font-mono grid grid-cols-2 gap-1">
                  {backupCodes.map((code) => (
                    <span key={code}>{code}</span>
                  ))}
                </div>
              </div>
            )}
            <form onSubmit={handleVerifyTotp} className="flex flex-wrap gap-3 items-end">
              <div className="flex-1 min-w-[200px]">
                <label htmlFor="mfa-verify-code" className="ly-label">
                  6-digit authenticator code
                </label>
                <input
                  id="mfa-verify-code"
                  type="text"
                  required
                  inputMode="numeric"
                  maxLength={10}
                  className="ly-input"
                  value={verifyCode}
                  onChange={(e) => setVerifyCode(e.target.value)}
                />
              </div>
              <button type="submit" className="ly-btn ly-btn-primary">
                Verify and activate
              </button>
            </form>
          </div>
        ) : (
          <form onSubmit={handleEnableMfa} className="space-y-3">
            <p className="text-sm text-[var(--color-text-muted)] m-0">
              Required for staff accounts and recommended for all learners.
            </p>
            <div>
              <label htmlFor="mfa-password" className="ly-label">
                Confirm your current password
              </label>
              <input
                id="mfa-password"
                type="password"
                required
                className="ly-input max-w-[320px]"
                value={mfaPassword}
                onChange={(e) => setMfaPassword(e.target.value)}
              />
            </div>
            <button type="submit" className="ly-btn ly-btn-primary">
              Start TOTP setup
            </button>
          </form>
        )}
      </section>

      <section className="ly-card space-y-3">
        <div className="flex items-center gap-2">
          <Download size={18} color="#0F5E4E" aria-hidden="true" />
          <h2 className="text-lg font-semibold m-0">Export your data</h2>
        </div>
        <p className="text-sm text-[var(--color-text-muted)] m-0">
          Download a JSON copy of your profile, skills, learning logs, posts, messages, and Lyca history.
        </p>
        <div>
          <a href="/api/account/export" className="ly-btn ly-btn-secondary">
            Download data export (JSON)
          </a>
        </div>
      </section>

      <section className="ly-card space-y-4">
        <div className="flex items-center gap-2">
          <Trash2 size={18} color="#B42318" aria-hidden="true" />
          <h2 className="text-lg font-semibold m-0 text-[var(--color-danger)]">Delete account</h2>
        </div>
        <p className="text-sm text-[var(--color-text-muted)] m-0">
          Permanently revokes sessions and deletes your personal profile, learning logs, posts, and uploaded files. This cannot be undone.
        </p>
        <form onSubmit={handleDeleteAccount} className="space-y-3 max-w-[360px]">
          <div>
            <label htmlFor="delete-password" className="ly-label">
              Current password
            </label>
            <input
              id="delete-password"
              type="password"
              required
              className="ly-input"
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="delete-confirm" className="ly-label">
              Type DELETE to confirm
            </label>
            <input
              id="delete-confirm"
              type="text"
              required
              pattern="DELETE"
              className="ly-input"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
            />
          </div>
          <button type="submit" className="ly-btn ly-btn-secondary text-[var(--color-danger)]">
            Permanently delete account
          </button>
        </form>
      </section>
    </div>
  );
}
