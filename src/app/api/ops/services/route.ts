import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, withRlsContext } from "@/db";
import * as schema from "@/db/schema";
import { requireAdminWithMfa } from "@/lib/auth/guards";
import { handleApiError, parseStrictJson } from "@/lib/security/http";
import { extractClientIpHash } from "@/lib/security/rate-limit";
import { sanitizePlainText } from "@/lib/security/sanitize";

const CreateServiceSchema = z
  .object({
    slug: z
      .string()
      .trim()
      .min(2)
      .max(60)
      .regex(/^[a-z0-9-]+$/, "Slug must contain lowercase letters, numbers, and hyphens"),
    title: z.string().trim().min(2).max(100),
    summary: z.string().trim().min(10).max(300),
    description: z.string().trim().min(20).max(2000),
    deliverables: z.string().trim().min(10).max(1000)
  })
  .strict();

export async function POST(request: Request): Promise<Response> {
  try {
    const session = await requireAdminWithMfa(request.headers);
    const parsed = await parseStrictJson(request, CreateServiceSchema);
    if (!parsed.ok) return parsed.response;

    const id = crypto.randomUUID();
    const ipHash = extractClientIpHash(request);

    await getDb().insert(schema.services).values({
      id,
      slug: parsed.data.slug,
      title: sanitizePlainText(parsed.data.title),
      summary: sanitizePlainText(parsed.data.summary),
      description: sanitizePlainText(parsed.data.description),
      deliverables: sanitizePlainText(parsed.data.deliverables),
      isActive: true,
      createdBy: session.user.id
    });

    await withRlsContext({ userId: session.user.id, role: session.user.role }, async (tx) => {
      await tx.insert(schema.adminAuditLogs).values({
        id: crypto.randomUUID(),
        actorId: session.user.id,
        action: "service.create",
        targetType: "service",
        targetId: id,
        metadata: { slug: parsed.data.slug },
        ipHash
      });
    });

    return NextResponse.json({ id, ok: true }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "ops.service_create_failed");
  }
}
