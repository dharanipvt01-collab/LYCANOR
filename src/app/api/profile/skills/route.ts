import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
import { requireAuth } from "@/lib/auth/guards";
import { handleApiError, parseStrictJson } from "@/lib/security/http";
import { sanitizePlainText } from "@/lib/security/sanitize";

const AddSkillSchema = z
  .object({
    skillId: z.string().min(1).max(100),
    evidenceNote: z.string().trim().max(400).default("")
  })
  .strict();

export async function POST(request: Request): Promise<Response> {
  try {
    const session = await requireAuth(undefined, request.headers);
    const parsed = await parseStrictJson(request, AddSkillSchema);
    if (!parsed.ok) return parsed.response;

    const db = getDb();
    const [skill] = await db
      .select({ id: schema.skills.id })
      .from(schema.skills)
      .where(eq(schema.skills.id, parsed.data.skillId))
      .limit(1);

    if (!skill) {
      return NextResponse.json({ error: "Skill not found" }, { status: 404 });
    }

    const cleanEvidence = sanitizePlainText(parsed.data.evidenceNote);
    const [existing] = await db
      .select()
      .from(schema.userSkills)
      .where(
        and(
          eq(schema.userSkills.userId, session.user.id),
          eq(schema.userSkills.skillId, skill.id)
        )
      )
      .limit(1);

    if (existing) {
      await db
        .update(schema.userSkills)
        .set({ evidenceNote: cleanEvidence })
        .where(eq(schema.userSkills.id, existing.id));
      return NextResponse.json({ id: existing.id, verificationStatus: existing.verificationStatus });
    }

    const id = crypto.randomUUID();
    await db.insert(schema.userSkills).values({
      id,
      userId: session.user.id,
      skillId: skill.id,
      verificationStatus: "self_declared",
      evidenceNote: cleanEvidence
    });

    return NextResponse.json({ id, verificationStatus: "self_declared" }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "profile.skills_add_failed");
  }
}
