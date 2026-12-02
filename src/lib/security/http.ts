import { NextResponse } from "next/server";
import type { z } from "zod";
import { AuthGuardError } from "@/lib/auth/guards";
import { logger } from "@/lib/logger";

export async function parseStrictJson<T extends z.ZodTypeAny>(
  request: Request,
  schema: T
): Promise<{ ok: true; data: z.infer<T> } | { ok: false; response: NextResponse }> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
    };
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const firstMsg = parsed.error.issues[0]?.message ?? "Invalid request payload";
    return {
      ok: false,
      response: NextResponse.json({ error: firstMsg }, { status: 400 })
    };
  }

  return { ok: true, data: parsed.data };
}

export function handleApiError(err: unknown, contextEvent: string): NextResponse {
  if (err instanceof AuthGuardError) {
    return NextResponse.json(
      { error: err.message, code: err.code },
      { status: err.status }
    );
  }
  logger.error(contextEvent, { error: err });
  return NextResponse.json(
    { error: "Unable to process request right now." },
    { status: 500 }
  );
}

const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^0\./,
  /^\[?::1\]?$/i,
  /^\[?fe80:/i,
  /^\[?fc00:/i,
  /^\[?fd/i,
  /\.local$/i,
  /\.internal$/i
];

export function isSafePublicHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") {
      return false;
    }
    const hostname = parsed.hostname.toLowerCase();
    if (!hostname) {
      return false;
    }
    for (const pattern of PRIVATE_HOST_PATTERNS) {
      if (pattern.test(hostname)) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}
