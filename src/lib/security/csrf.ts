import { isAllowedOrigin } from "@/lib/security/cors";

const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function verifyCsrfOrigin(request: Request): { ok: true } | { ok: false; reason: string } {
  if (!STATE_CHANGING_METHODS.has(request.method.toUpperCase())) {
    return { ok: true };
  }

  const secFetchSite = request.headers.get("sec-fetch-site");
  if (secFetchSite === "cross-site") {
    return { ok: false, reason: "Cross-site state-changing request rejected" };
  }

  const origin = request.headers.get("origin");
  if (origin) {
    if (!isAllowedOrigin(origin)) {
      return { ok: false, reason: "Disallowed Origin header" };
    }
    return { ok: true };
  }

  const referer = request.headers.get("referer");
  if (referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (!isAllowedOrigin(refOrigin)) {
        return { ok: false, reason: "Disallowed Referer origin" };
      }
      return { ok: true };
    } catch {
      return { ok: false, reason: "Malformed Referer header" };
    }
  }

  // Browser state-changing requests always send Origin or Referer.
  // Non-browser API callers in tests explicitly supply Origin when testing browser boundaries.
  if (process.env.NODE_ENV === "production") {
    return { ok: false, reason: "Missing Origin or Referer on state-changing request" };
  }

  return { ok: true };
}
