import { afterEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/db/schema";
import { POST as signupPost } from "@/app/api/auth/signup/route";
import { POST as authAllPost } from "@/app/api/auth/[...all]/route";
import { AuthGuardError, requireAdminWithMfa, requireAuth } from "@/lib/auth/guards";
import { suspendAndPurgeUnderageAccount } from "@/lib/auth/underage-cleanup";
import { getTestEmailOutbox } from "@/lib/email";
import { createTestDatabase, type TestDbContext } from "./helpers/test-db";

function extractFirstUrl(text: string): string {
  const match = text.match(/https?:\/\/[^\s]+/);
  if (!match) {
    throw new Error(`No URL found in email text: ${text}`);
  }
  return match[0];
}

describe("Auth foundation, Argon2id, Verification, Password Reset, and Role/MFA guards", () => {
  let ctx: TestDbContext | null = null;

  afterEach(async () => {
    if (ctx) {
      await ctx.cleanup();
      ctx = null;
    }
  });

  it("blocks raw Better Auth /api/auth/sign-up/email bypass and rejects unknown fields on /api/auth/signup", async () => {
    ctx = await createTestDatabase();

    const rawBypass = await authAllPost(
      new Request("http://localhost:3000/api/auth/sign-up/email", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000"
        },
        body: JSON.stringify({
          name: "Bypass Attempt",
          email: "bypass@example.com",
          password: "ValidLongPassword!2026"
        })
      })
    );
    expect(rawBypass.status).toBe(404);

    const unknownFieldAttempt = await signupPost(
      new Request("http://localhost:3000/api/auth/signup", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000"
        },
        body: JSON.stringify({
          name: "Escalation Attempt",
          email: "escalate@example.com",
          password: "ValidLongPassword!2026",
          dob: "2000-01-10",
          consentAccepted: true,
          role: "admin"
        })
      })
    );
    expect(unknownFieldAttempt.status).toBe(400);
    expect(await ctx.db.select().from(schema.user)).toHaveLength(0);
  });

  it("creates an 18+ account with argon2id, verifies email, issues HttpOnly cookie, resets password with single-use token, and prevents enumeration", async () => {
    ctx = await createTestDatabase();

    const signupRes = await signupPost(
      new Request("http://localhost:3000/api/auth/signup", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000"
        },
        body: JSON.stringify({
          name: "Asha Learner",
          email: "Asha@Example.com",
          password: "ValidLongPassword!2026",
          dob: "2001-04-12",
          consentAccepted: true
        })
      })
    );
    expect(signupRes.status).toBe(201);

    const [createdUser] = await ctx.db.select().from(schema.user);
    expect(createdUser?.email).toBe("asha@example.com");
    expect(createdUser?.role).toBe("student");
    expect(createdUser?.emailVerified).toBe(false);
    expect(createdUser?.ageVerifiedAt).toBeTruthy();

    const [createdAccount] = await ctx.db.select().from(schema.account);
    expect(createdAccount?.password).toMatch(/^\$argon2id\$/);

    // Duplicate signup must return uniform response without revealing account existence
    const dupRes = await signupPost(
      new Request("http://localhost:3000/api/auth/signup", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
          "x-forwarded-for": "10.0.0.5"
        },
        body: JSON.stringify({
          name: "Asha Learner",
          email: "asha@example.com",
          password: "AnotherLongPassword!2026",
          dob: "2001-04-12",
          consentAccepted: true
        })
      })
    );
    expect(dupRes.status).toBe(201);

    // Sign-in before verification must fail
    const unverifiedSignIn = await authAllPost(
      new Request("http://localhost:3000/api/auth/sign-in/email", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000"
        },
        body: JSON.stringify({
          email: "asha@example.com",
          password: "ValidLongPassword!2026"
        })
      })
    );
    expect(unverifiedSignIn.ok).toBe(false);

    // Verify email via token from outbox
    const verifyMail = getTestEmailOutbox().find((m) => m.subject.includes("Verify your LYCANOR email"));
    expect(verifyMail).toBeDefined();
    const verifyUrl = new URL(extractFirstUrl(verifyMail!.text));
    const token = verifyUrl.searchParams.get("token");
    expect(token).toBeTruthy();

    const { GET: authAllGet } = await import("@/app/api/auth/[...all]/route");
    const verifyRes = await authAllGet(
      new Request(`http://localhost:3000/api/auth/verify-email?token=${encodeURIComponent(token!)}`, {
        method: "GET"
      })
    );
    expect(verifyRes.ok).toBe(true);

    // Now sign in succeeds and returns HttpOnly SameSite=Lax cookie
    const signInRes = await authAllPost(
      new Request("http://localhost:3000/api/auth/sign-in/email", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000"
        },
        body: JSON.stringify({
          email: "asha@example.com",
          password: "ValidLongPassword!2026"
        })
      })
    );
    expect(signInRes.status).toBe(200);
    const setCookie = signInRes.headers.get("set-cookie") ?? "";
    expect(setCookie.toLowerCase()).toContain("httponly");
    expect(setCookie.toLowerCase()).toContain("samesite=lax");

    const cookieHeader = setCookie.split(";")[0] ?? "";
    const authedSession = await requireAuth(["student"], new Headers({ cookie: cookieHeader }));
    expect(authedSession.user.role).toBe("student");

    // Student cannot pass admin MFA guard
    await expect(
      requireAdminWithMfa(new Headers({ cookie: cookieHeader }))
    ).rejects.toBeInstanceOf(AuthGuardError);

    // Promote user to admin WITHOUT MFA -> still blocked by requireAdminWithMfa
    await ctx.db
      .update(schema.user)
      .set({ role: "admin" })
      .where(eq(schema.user.id, createdUser!.id));
    await expect(
      requireAdminWithMfa(new Headers({ cookie: cookieHeader }))
    ).rejects.toMatchObject({ status: 403, code: "MFA_REQUIRED" });

    // Enable twoFactorEnabled -> passes requireAdminWithMfa
    await ctx.db
      .update(schema.user)
      .set({ twoFactorEnabled: true })
      .where(eq(schema.user.id, createdUser!.id));
    const adminSession = await requireAdminWithMfa(new Headers({ cookie: cookieHeader }));
    expect(adminSession.user.role).toBe("admin");

    // Password reset: request -> reset -> session revoked -> token single-use
    const resetReq = await authAllPost(
      new Request("http://localhost:3000/api/auth/request-password-reset", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000"
        },
        body: JSON.stringify({
          email: "asha@example.com",
          redirectTo: "/reset-password"
        })
      })
    );
    expect(resetReq.status).toBe(200);

    const resetMail = getTestEmailOutbox().find((m) => m.subject.includes("Reset your LYCANOR password"));
    expect(resetMail).toBeDefined();
    const resetUrl = new URL(extractFirstUrl(resetMail!.text));
    const resetToken = resetUrl.searchParams.get("token");
    expect(resetToken).toBeTruthy();

    const resetDo = await authAllPost(
      new Request("http://localhost:3000/api/auth/reset-password", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000"
        },
        body: JSON.stringify({
          newPassword: "UpdatedStrongPassword!2026",
          token: resetToken
        })
      })
    );
    expect(resetDo.status).toBe(200);

    // Prior session must be revoked after password reset
    await expect(requireAuth(undefined, new Headers({ cookie: cookieHeader }))).rejects.toMatchObject({
      status: 401
    });

    // Reusing the same reset token must fail (single-use)
    const reuseRes = await authAllPost(
      new Request("http://localhost:3000/api/auth/reset-password", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000"
        },
        body: JSON.stringify({
          newPassword: "AnotherStrongPassword!2026",
          token: resetToken
        })
      })
    );
    expect(reuseRes.ok).toBe(false);
  });

  it("suspends and purges personal data when an existing account is discovered to belong to someone under 18", async () => {
    ctx = await createTestDatabase();

    await signupPost(
      new Request("http://localhost:3000/api/auth/signup", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000"
        },
        body: JSON.stringify({
          name: "Existing User",
          email: "existing@example.com",
          password: "ValidLongPassword!2026",
          dob: "2000-01-01",
          consentAccepted: true
        })
      })
    );

    const [target] = await ctx.db.select().from(schema.user);
    expect(target).toBeDefined();

    await suspendAndPurgeUnderageAccount({
      targetUserId: target!.id,
      actorId: target!.id,
      ipHash: "test-ip-hash"
    });

    const [afterUser] = await ctx.db.select().from(schema.user).where(eq(schema.user.id, target!.id));
    expect(afterUser?.status).toBe("suspended_underage");
    expect(afterUser?.email).not.toContain("existing@example.com");
    expect(await ctx.db.select().from(schema.profiles)).toHaveLength(0);
    expect(await ctx.db.select().from(schema.account)).toHaveLength(0);
    expect(await ctx.db.select().from(schema.adminAuditLogs)).toHaveLength(1);
  });
});
