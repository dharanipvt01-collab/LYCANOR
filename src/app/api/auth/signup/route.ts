import { NextResponse } from "next/server";
import { z } from "zod";
import { DateOfBirthSchema, evaluateAgeGate } from "@/lib/age-gate";
import { getAuth } from "@/lib/auth";
import { CURRENT_CONSENT_VERSION, runWithVerifiedSignup } from "@/lib/auth/signup-context";
import { logger } from "@/lib/logger";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { enforceRateLimit, extractClientIp, extractClientIpHash } from "@/lib/security/rate-limit";
import { sanitizePlainText } from "@/lib/security/sanitize";
import { verifyBotToken } from "@/lib/security/turnstile";

const SignupRequestSchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
    email: z.string().trim().email("Enter a valid email address").max(254),
    password: z.string().min(12, "Password must be at least 12 characters").max(128),
    dob: DateOfBirthSchema,
    consentAccepted: z.literal(true, {
      error: "You must accept the privacy and terms notice to register"
    }),
    botToken: z.string().max(4096).optional()
  })
  .strict();

export async function POST(request: Request): Promise<Response> {
  const csrf = verifyCsrfOrigin(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const ipHash = extractClientIpHash(request);
  const ipLimit = await enforceRateLimit(`signup:ip:${ipHash}`, {
    windowSeconds: 900,
    max: 5
  });
  if (!ipLimit.ok) {
    return ipLimit.response;
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = SignupRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Invalid sign-up details";
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  // Age gate runs strictly in memory before any DB write or PII logging
  const ageResult = evaluateAgeGate(parsed.data.dob);
  if (!ageResult.allowed) {
    return NextResponse.json(
      { error: ageResult.message },
      { status: ageResult.reason === "underage" ? 403 : 400 }
    );
  }

  const clientIp = extractClientIp(request);
  const botCheck = await verifyBotToken(parsed.data.botToken, clientIp);
  if (!botCheck.ok) {
    return NextResponse.json({ error: botCheck.reason }, { status: 400 });
  }

  const cleanName = sanitizePlainText(parsed.data.name);
  if (cleanName.length < 2) {
    return NextResponse.json({ error: "Name must contain valid text" }, { status: 400 });
  }
  const normalizedEmail = parsed.data.email.toLowerCase();

  try {
    const now = new Date();
    await runWithVerifiedSignup(
      {
        ageVerifiedAt: now,
        consentAcceptedAt: now,
        consentVersion: CURRENT_CONSENT_VERSION
      },
      async () => {
        await getAuth().api.signUpEmail({
          body: {
            name: cleanName,
            email: normalizedEmail,
            password: parsed.data.password,
            callbackURL: "/verify-email"
          },
          headers: request.headers
        });
      }
    );

    return NextResponse.json(
      {
        ok: true,
        message: "If your details are eligible, check your email for a verification link."
      },
      { status: 201 }
    );
  } catch (err) {
    logger.error("auth.signup_failed", { error: err });
    return NextResponse.json(
      { error: "Unable to complete sign-up right now. Please try again." },
      { status: 400 }
    );
  }
}
