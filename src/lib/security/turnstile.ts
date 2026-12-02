import { getEnv } from "@/lib/env";

const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export async function verifyBotToken(
  token: string | undefined,
  remoteIp?: string | null
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const env = getEnv();

  if (!env.TURNSTILE_SECRET_KEY) {
    if (env.NODE_ENV === "production") {
      return { ok: false, reason: "Bot protection is not configured" };
    }
    return { ok: true };
  }

  if (!token || token.trim().length < 10) {
    return { ok: false, reason: "Verification check is required" };
  }

  const body = new URLSearchParams({
    secret: env.TURNSTILE_SECRET_KEY,
    response: token.trim(),
    ...(remoteIp ? { remoteip: remoteIp } : {})
  });

  const response = await fetch(TURNSTILE_VERIFY_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body
  });

  if (!response.ok) {
    return { ok: false, reason: "Unable to verify bot check" };
  }

  const result = (await response.json()) as { success?: boolean };
  if (!result.success) {
    return { ok: false, reason: "Bot check failed" };
  }

  return { ok: true };
}
