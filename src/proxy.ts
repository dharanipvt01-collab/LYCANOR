import { NextRequest, NextResponse } from "next/server";
import { buildCorsHeaders, isAllowedOrigin } from "@/lib/security/cors";
import { verifyCsrfOrigin } from "@/lib/security/csrf";

function buildCsp(nonce: string): string {
  const isDev = process.env.NODE_ENV !== "production";
  const scriptDirectives = isDev
    ? `'self' 'nonce-${nonce}' 'unsafe-eval'`
    : `'self' 'nonce-${nonce}' 'strict-dynamic'`;
  const styleDirectives = isDev ? `'self' 'unsafe-inline'` : `'self'`;

  return [
    "default-src 'self'",
    `script-src ${scriptDirectives}`,
    `style-src ${styleDirectives}`,
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "font-src 'self'",
    "connect-src 'self' https://challenges.cloudflare.com",
    "frame-src https://challenges.cloudflare.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ["upgrade-insecure-requests"])
  ].join("; ");
}

function applySecurityHeaders(response: NextResponse, csp: string): NextResponse {
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), browsing-topics=()"
  );
  response.headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  response.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  return response;
}

export function proxy(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildCsp(nonce);

  // Explicitly block dotfile or hidden source probes
  if (
    pathname.startsWith("/.") ||
    pathname.includes("/.git") ||
    pathname.includes("/.env") ||
    pathname.endsWith(".map")
  ) {
    return applySecurityHeaders(
      new NextResponse("Not Found", { status: 404 }),
      csp
    );
  }

  if (pathname.startsWith("/api/")) {
    const origin = request.headers.get("origin");
    const corsHeaders = buildCorsHeaders(origin);

    if (request.method === "OPTIONS") {
      if (origin && !isAllowedOrigin(origin)) {
        return applySecurityHeaders(
          NextResponse.json({ error: "Origin not allowed" }, { status: 403 }),
          csp
        );
      }
      const preflight = new NextResponse(null, { status: 204, headers: corsHeaders });
      return applySecurityHeaders(preflight, csp);
    }

    if (origin && !isAllowedOrigin(origin)) {
      return applySecurityHeaders(
        NextResponse.json({ error: "Origin not allowed" }, { status: 403 }),
        csp
      );
    }

    const csrfResult = verifyCsrfOrigin(request);
    if (!csrfResult.ok) {
      return applySecurityHeaders(
        NextResponse.json({ error: "Request origin rejected" }, { status: 403 }),
        csp
      );
    }

    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-nonce", nonce);
    const response = NextResponse.next({
      request: { headers: requestHeaders }
    });
    corsHeaders.forEach((value, key) => response.headers.set(key, value));
    response.headers.set("Cache-Control", "no-store");
    return applySecurityHeaders(response, csp);
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  const response = NextResponse.next({
    request: { headers: requestHeaders }
  });
  return applySecurityHeaders(response, csp);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"]
};
