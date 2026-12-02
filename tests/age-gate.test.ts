import { afterEach, describe, expect, it } from "vitest";
import { evaluateAgeGate } from "@/lib/age-gate";
import { getTestEmailOutbox } from "@/lib/email";
import { POST as signupPost } from "@/app/api/auth/signup/route";
import * as schema from "@/db/schema";
import { createTestDatabase, type TestDbContext } from "./helpers/test-db";

describe("18+ Age Gate", () => {
  let ctx: TestDbContext | null = null;

  afterEach(async () => {
    if (ctx) {
      await ctx.cleanup();
      ctx = null;
    }
  });

  it("blocks under-18 boundary dates and invalid calendar dates in memory", () => {
    const ref = new Date("2026-12-02T00:00:00Z");

    expect(evaluateAgeGate("2008-12-03", ref)).toMatchObject({
      allowed: false,
      reason: "underage"
    });
    expect(evaluateAgeGate("2008-12-02", ref)).toEqual({
      allowed: true,
      ageYears: 18
    });
    expect(evaluateAgeGate("2007-02-29", ref)).toMatchObject({
      allowed: false,
      reason: "invalid_date"
    });
    expect(evaluateAgeGate("2027-01-01", ref)).toMatchObject({
      allowed: false,
      reason: "future_date"
    });
  });

  it("blocks under-18 signup via HTTP API and persists zero user, email, or DOB rows", async () => {
    ctx = await createTestDatabase();

    const response = await signupPost(
      new Request("http://localhost:3000/api/auth/signup", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000"
        },
        body: JSON.stringify({
          name: "Minor User",
          email: "minor@example.com",
          password: "ValidLongPassword!2026",
          dob: "2012-06-15",
          consentAccepted: true
        })
      })
    );

    expect(response.status).toBe(403);
    const body = (await response.json()) as { error: string };
    expect(body.error).toMatch(/18 years old/i);

    const users = await ctx.db.select().from(schema.user);
    const accounts = await ctx.db.select().from(schema.account);
    const verifications = await ctx.db.select().from(schema.verification);
    const profiles = await ctx.db.select().from(schema.profiles);
    const logs = await ctx.db.select().from(schema.adminAuditLogs);

    expect(users).toHaveLength(0);
    expect(accounts).toHaveLength(0);
    expect(verifications).toHaveLength(0);
    expect(profiles).toHaveLength(0);
    expect(logs).toHaveLength(0);
    expect(getTestEmailOutbox()).toHaveLength(0);
  });
});
