import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, withRlsContext } from "@/db";
import * as schema from "@/db/schema";
import { requireAuth } from "@/lib/auth/guards";
import { handleApiError, parseStrictJson } from "@/lib/security/http";
import { sanitizePlainText } from "@/lib/security/sanitize";

const VerifySkillSchema = z
  .object({
    evidenceNote: z.string().trim().max(400).optional()
  })
  .strict();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const session = await requireAuth(["mentor", "admin"], request.headers);
    const parsed = await parseStrictJson(request, VerifySkillSchema);
    if (!parsed.ok) return parsed.response;

    const { id: userSkillId } = await context.params;
    const db = getDb();

    const [existing] = await db
      .select()
      .from(schema.userSkills)
      .where(eq(schema.userSkills.id, userSkillId))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "User skill record not found" }, { status: 404 });
    }

    await db
      .update(schema.userSkills)
      .set({
        verificationStatus: "verified",
        verifiedBy: session.user.id,
        verifiedAt: new Date(),
        ...(parsed.data.evidenceNote !== undefined
          ? { evidenceNote: sanitizePlainText(parsed.data.evidenceNote) }
          : {})
      })
      .where(eq(schema.userSkills.id, existing.id));

    await withRlsContext(
      { userId: session.user.id, role: session.user.role, context: "system_notify" },
      async (tx) => {
        await tx.insert(schema.notifications).values({
          id: crypto.randomUUID(),
          userId: existing.userId,
          type: "skill_verified",
          title: "Skill verified by mentor",
          body: "One of your skills has been marked Verified on your profile.",
          linkPath: "/profile"
        });
      }
    );

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err, "reviewer.verify_skill_failed");
  }
}
