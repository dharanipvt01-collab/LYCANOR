import crypto from "node:crypto";
import { getDb } from "../src/db";
import * as schema from "../src/db/schema";
import { hashPasswordArgon2id } from "../src/lib/auth";
import { ensureCatalogSeeded } from "../src/lib/domain/bootstrap";

async function seedDemo(): Promise<void> {
  if (process.env.NODE_ENV !== "development") {
    throw new Error("Demo data seeding is strictly restricted to NODE_ENV=development");
  }

  await ensureCatalogSeeded();
  const db = getDb();
  const now = new Date();
  const demoPasswordHash = await hashPasswordArgon2id("DemoOnlyPass!2026");

  const usersToSeed = [
    { id: "demo-student-1", name: "[DEMO] Aarav Student", email: "demo.student@example.invalid", role: "student" as const },
    { id: "demo-mentor-1", name: "[DEMO] Meera Mentor", email: "demo.mentor@example.invalid", role: "mentor" as const }
  ];

  for (const u of usersToSeed) {
    await db
      .insert(schema.user)
      .values({
        id: u.id,
        name: u.name,
        email: u.email,
        emailVerified: true,
        role: u.role,
        status: "active",
        ageVerifiedAt: now,
        consentAcceptedAt: now,
        consentVersion: "2026-12-01"
      })
      .onConflictDoNothing();

    await db
      .insert(schema.account)
      .values({
        id: `acc-${u.id}`,
        accountId: u.id,
        providerId: "credential",
        userId: u.id,
        password: demoPasswordHash
      })
      .onConflictDoNothing();

    await db
      .insert(schema.profiles)
      .values({
        userId: u.id,
        displayName: u.name,
        headline: "[DEMO] Development sample profile",
        primaryServiceId: "svc-fullstack-web"
      })
      .onConflictDoNothing();
  }

  await db
    .insert(schema.challenges)
    .values({
      id: "demo-challenge-1",
      title: "[DEMO] Build an Accessible Form Validator",
      description: "[DEMO] Practice challenge for development only. Validate fields without external libraries.",
      startsAt: now,
      endsAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
      status: "active",
      createdBy: "demo-mentor-1"
    })
    .onConflictDoNothing();

  await db
    .insert(schema.posts)
    .values({
      id: "demo-post-1",
      authorId: "demo-student-1",
      serviceId: "svc-fullstack-web",
      title: "[DEMO] Completed TypeScript validation module",
      body: "[DEMO] Sample development post showing service enrollment and practiced TypeScript skills.",
      skillsSummary: ["TypeScript", "Zod"],
      projectLabel: "[DEMO] Intake Form Validator",
      status: "published"
    })
    .onConflictDoNothing();

  console.log("[DEMO] Development sample records ensured.", crypto.randomUUID().slice(0, 8));
}

seedDemo().catch((err) => {
  console.error(err);
  process.exit(1);
});
