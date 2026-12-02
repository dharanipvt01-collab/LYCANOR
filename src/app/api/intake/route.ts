import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, withRlsContext } from "@/db";
import * as schema from "@/db/schema";
import { getEnv } from "@/lib/env";
import { sendTransactionalEmail } from "@/lib/email";
import { handleApiError, parseStrictJson } from "@/lib/security/http";
import { enforceRateLimit, extractClientIp, extractClientIpHash } from "@/lib/security/rate-limit";
import { sanitizePlainText } from "@/lib/security/sanitize";
import { verifyBotToken } from "@/lib/security/turnstile";

const IntakeRequestSchema = z
  .object({
    title: z.string().trim().min(5, "Project title must be at least 5 characters").max(160),
    description: z.string().trim().min(20, "Project description must be at least 20 characters").max(4000),
    skillsNeeded: z.array(z.string().trim().min(1).max(60)).min(1, "List at least one skill").max(12),
    budgetRange: z.string().trim().min(2, "Budget range is required").max(80),
    deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Deadline must be in YYYY-MM-DD format"),
    contactName: z.string().trim().min(2, "Contact name is required").max(100),
    contactEmail: z.string().trim().email("Enter a valid contact email").max(254),
    botToken: z.string().max(4096).optional(),
    honeypot: z.string().max(0).optional().default("")
  })
  .strict();

export async function POST(request: Request): Promise<Response> {
  try {
    const ipHash = extractClientIpHash(request);
    const limit = await enforceRateLimit(`intake:ip:${ipHash}`, {
      windowSeconds: 3600,
      max: 5
    });
    if (!limit.ok) return limit.response;

    const parsed = await parseStrictJson(request, IntakeRequestSchema);
    if (!parsed.ok) return parsed.response;

    const clientIp = extractClientIp(request);
    const botCheck = await verifyBotToken(parsed.data.botToken, clientIp);
    if (!botCheck.ok) {
      return NextResponse.json({ error: botCheck.reason }, { status: 400 });
    }

    const cleanTitle = sanitizePlainText(parsed.data.title);
    const cleanDesc = sanitizePlainText(parsed.data.description);
    const cleanBudget = sanitizePlainText(parsed.data.budgetRange);
    const cleanContactName = sanitizePlainText(parsed.data.contactName);
    const cleanSkills = parsed.data.skillsNeeded.map((s) => sanitizePlainText(s)).filter(Boolean);

    if (cleanTitle.length < 5 || cleanDesc.length < 20 || cleanSkills.length === 0) {
      return NextResponse.json({ error: "Please provide complete project details" }, { status: 400 });
    }

    const id = crypto.randomUUID();
    await withRlsContext({ context: "public_intake" }, async (tx) => {
      await tx.insert(schema.clientRequests).values({
        id,
        title: cleanTitle,
        description: cleanDesc,
        skillsNeeded: cleanSkills,
        budgetRange: cleanBudget,
        deadline: parsed.data.deadline,
        contactName: cleanContactName,
        contactEmail: parsed.data.contactEmail.toLowerCase(),
        status: "new"
      });
    });

    const env = getEnv();
    await sendTransactionalEmail({
      to: env.ADMIN_NOTIFY_EMAIL,
      subject: `New LYCANOR project request: ${cleanTitle}`,
      text: [
        "A new client project request was submitted.",
        `Title: ${cleanTitle}`,
        `Budget range: ${cleanBudget}`,
        `Target deadline: ${parsed.data.deadline}`,
        `Skills needed: ${cleanSkills.join(", ")}`,
        "",
        "Review and triage this request inside the staff ops console."
      ].join("\n")
    });

    const admins = await getDb()
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.role, "admin"));

    if (admins.length > 0) {
      await withRlsContext({ context: "system_notify" }, async (tx) => {
        for (const admin of admins) {
          await tx.insert(schema.notifications).values({
            id: crypto.randomUUID(),
            userId: admin.id,
            type: "client_intake",
            title: "New client project request",
            body: cleanTitle,
            linkPath: "/home"
          });
        }
      });
    }

    return NextResponse.json(
      {
        ok: true,
        message: "Thank you. Lycanor staff will review your project request and follow up by email."
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err, "intake.submit_failed");
  }
}
