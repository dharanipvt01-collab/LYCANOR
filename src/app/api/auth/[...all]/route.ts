import { NextResponse } from "next/server";
import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { enforceRateLimit, extractClientIpHash } from "@/lib/security/rate-limit";

function isBlockedRawSignupPath(urlString: string): boolean {
  const { pathname } = new URL(urlString);
  return pathname === "/api/auth/sign-up/email" || pathname === "/api/auth/sign-up/email/";
}

export async function GET(request: Request): Promise<Response> {
  if (isBlockedRawSignupPath(request.url)) {
    return NextResponse.json({ error: "Not Found" }, { status: 404 });
  }
  const handler = toNextJsHandler(getAuth());
  return handler.GET(request);
}

export async function POST(request: Request): Promise<Response> {
  if (isBlockedRawSignupPath(request.url)) {
    return NextResponse.json({ error: "Not Found" }, { status: 404 });
  }

  const csrf = verifyCsrfOrigin(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const ipHash = extractClientIpHash(request);
  const { pathname } = new URL(request.url);
  const limitRule = pathname.includes("sign-in")
    ? { windowSeconds: 60, max: 10 }
    : pathname.includes("reset") || pathname.includes("password")
      ? { windowSeconds: 300, max: 5 }
      : { windowSeconds: 60, max: 20 };

  const ipLimit = await enforceRateLimit(`auth:${pathname}:${ipHash}`, limitRule);
  if (!ipLimit.ok) {
    return ipLimit.response;
  }

  const handler = toNextJsHandler(getAuth());
  return handler.POST(request);
}
