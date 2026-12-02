import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { BetterAuthRateLimitStorage } from "better-auth";
import { executeRawSql } from "@/db";
import { getEnv } from "@/lib/env";

export interface RateLimitRule {
  windowSeconds: number;
  max: number;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfter: number | null;
  count: number;
}

export function extractClientIp(request: Request): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const first = forwardedFor.split(",")[0]?.trim();
    if (first) {
      return first;
    }
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }
  return "127.0.0.1";
}

export function hashIp(ip: string): string {
  const secret = process.env.AUTH_SECRET || "dev-rate-limit-salt";
  return crypto.createHmac("sha256", secret).update(ip).digest("hex").slice(0, 24);
}

export function extractClientIpHash(request: Request): string {
  return hashIp(extractClientIp(request));
}

export async function consumeRateLimit(
  key: string,
  rule: RateLimitRule
): Promise<RateLimitResult> {
  const statement = `
    INSERT INTO rate_limits ("key", "window_start", "count")
    VALUES ($1, NOW(), 1)
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE
        WHEN rate_limits."window_start" + ($2 * INTERVAL '1 second') <= NOW() THEN 1
        ELSE rate_limits."count" + 1
      END,
      "window_start" = CASE
        WHEN rate_limits."window_start" + ($2 * INTERVAL '1 second') <= NOW() THEN NOW()
        ELSE rate_limits."window_start"
      END
    RETURNING
      "count",
      GREATEST(1, CEIL(EXTRACT(EPOCH FROM ("window_start" + ($2 * INTERVAL '1 second') - NOW()))))::int AS "retry_after";
  `;

  const result = await executeRawSql(statement, [key, rule.windowSeconds]);
  const row = result.rows[0] as { count: number; retry_after: number } | undefined;
  const count = Number(row?.count ?? 1);
  const retryAfter = Number(row?.retry_after ?? rule.windowSeconds);

  if (count > rule.max) {
    return {
      allowed: false,
      retryAfter,
      count
    };
  }

  return {
    allowed: true,
    retryAfter: null,
    count
  };
}

export async function enforceRateLimit(
  key: string,
  rule: RateLimitRule
): Promise<{ ok: true } | { ok: false; response: NextResponse }> {
  const result = await consumeRateLimit(key, rule);
  if (!result.allowed) {
    const retryAfter = result.retryAfter ?? rule.windowSeconds;
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Too many requests. Please wait before trying again." },
        {
          status: 429,
          headers: {
            "Retry-After": String(retryAfter)
          }
        }
      )
    };
  }
  return { ok: true };
}

export const pgRateLimitStorage: BetterAuthRateLimitStorage = {
  async consume(key, rule) {
    const env = getEnv();
    void env;
    const result = await consumeRateLimit(`ba:${key}`, {
      windowSeconds: rule.window,
      max: rule.max
    });
    return {
      allowed: result.allowed,
      retryAfter: result.retryAfter
    };
  }
};
