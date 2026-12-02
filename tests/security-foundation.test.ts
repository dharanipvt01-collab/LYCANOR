import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { proxy } from "@/proxy";
import { logger } from "@/lib/logger";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { sanitizePlainText, sanitizeRichTextHtml } from "@/lib/security/sanitize";
import { createTestDatabase, type TestDbContext } from "./helpers/test-db";

describe("Security foundation: headers, CORS, CSRF, rate limiting, redaction, sanitization", () => {
  let ctx: TestDbContext | null = null;

  afterEach(async () => {
    vi.restoreAllMocks();
    if (ctx) {
      await ctx.cleanup();
      ctx = null;
    }
  });

  it("sets strict security headers and blocks exposed dotfiles and source maps", async () => {
    ctx = await createTestDatabase();

    const pageRes = proxy(new NextRequest("http://localhost:3000/"));
    const csp = pageRes.headers.get("content-security-policy") ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("script-src 'self' 'unsafe-inline'");
    expect(pageRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(pageRes.headers.get("x-frame-options")).toBe("DENY");
    expect(pageRes.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(pageRes.headers.get("permissions-policy")).toContain("camera=()");
    expect(pageRes.headers.get("strict-transport-security")).toContain("max-age=");

    for (const probePath of ["/.env", "/.git/config", "/_next/app.js.map"]) {
      const probeRes = proxy(new NextRequest(`http://localhost:3000${probePath}`));
      expect(probeRes.status).toBe(404);
    }
  });

  it("enforces explicit CORS origin allowlist and blocks cross-site state changes", async () => {
    ctx = await createTestDatabase();

    const evilApiRes = proxy(
      new NextRequest("http://localhost:3000/api/health", {
        method: "GET",
        headers: { origin: "https://evil.example" }
      })
    );
    expect(evilApiRes.status).toBe(403);
    expect(evilApiRes.headers.get("access-control-allow-origin")).toBeNull();

    const allowedApiRes = proxy(
      new NextRequest("http://localhost:3000/api/health", {
        method: "GET",
        headers: { origin: "http://localhost:3000" }
      })
    );
    expect(allowedApiRes.status).toBe(200);
    expect(allowedApiRes.headers.get("access-control-allow-origin")).toBe("http://localhost:3000");
    expect(allowedApiRes.headers.get("access-control-allow-credentials")).toBe("true");

    const crossSiteMutation = proxy(
      new NextRequest("http://localhost:3000/api/auth/signup", {
        method: "POST",
        headers: {
          origin: "http://localhost:3000",
          "sec-fetch-site": "cross-site"
        }
      })
    );
    expect(crossSiteMutation.status).toBe(403);
  });

  it("enforces atomic PostgreSQL rate limits and returns 429 with Retry-After", async () => {
    ctx = await createTestDatabase();

    const key = "test:limit:ip1";
    expect((await enforceRateLimit(key, { windowSeconds: 60, max: 2 })).ok).toBe(true);
    expect((await enforceRateLimit(key, { windowSeconds: 60, max: 2 })).ok).toBe(true);

    const blocked = await enforceRateLimit(key, { windowSeconds: 60, max: 2 });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.response.status).toBe(429);
      expect(Number(blocked.response.headers.get("retry-after"))).toBeGreaterThan(0);
    }
  });

  it("redacts sensitive PII and secrets from structured logs and strips XSS payloads", () => {
    const spy = vi.spyOn(console, "info").mockImplementation(() => {});
    logger.info("test.event", {
      email: "user@example.com",
      password: "secretPassword",
      dob: "2000-01-01",
      token: "tok_123",
      safeField: "ok"
    });
    const output = spy.mock.calls[0]?.[0] as string;
    expect(output).not.toContain("user@example.com");
    expect(output).not.toContain("secretPassword");
    expect(output).not.toContain("2000-01-01");
    expect(output).not.toContain("tok_123");
    expect(output).toContain("[REDACTED]");
    expect(output).toContain("ok");

    expect(sanitizePlainText('<script>alert(1)</script>Hello <img src=x onerror=alert(1)>')).toBe("Hello");
    const safeHtml = sanitizeRichTextHtml(
      '<p>Hi</p><script>evil()</script><a href="javascript:alert(1)">bad</a><a href="https://example.com">good</a>'
    );
    expect(safeHtml).not.toContain("<script>");
    expect(safeHtml).not.toContain("javascript:");
    expect(safeHtml).toContain('href="https://example.com"');
  });
});
