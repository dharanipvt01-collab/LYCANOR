import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
import { requireAuth } from "@/lib/auth/guards";
import { handleApiError, parseStrictJson } from "@/lib/security/http";
import { enforceRateLimit, extractClientIpHash } from "@/lib/security/rate-limit";
import { sanitizePlainText } from "@/lib/security/sanitize";

const CreatePostSchema = z
  .object({
    title: z.string().trim().min(3, "Title must be at least 3 characters").max(140),
    body: z.string().trim().min(10, "Post body must be at least 10 characters").max(2500),
    serviceId: z.string().min(1).max(100).optional().nullable(),
    skillsSummary: z.array(z.string().trim().min(1).max(40)).max(8).default([]),
    projectLabel: z.string().trim().max(120).optional().default("")
  })
  .strict();

export async function GET(request: Request): Promise<Response> {
  try {
    const session = await requireAuth(undefined, request.headers);
    const db = getDb();

    const rows = await db
      .select({
        id: schema.posts.id,
        authorId: schema.posts.authorId,
        authorName: schema.profiles.displayName,
        serviceId: schema.posts.serviceId,
        serviceTitle: schema.services.title,
        title: schema.posts.title,
        body: schema.posts.body,
        skillsSummary: schema.posts.skillsSummary,
        projectLabel: schema.posts.projectLabel,
        createdAt: schema.posts.createdAt
      })
      .from(schema.posts)
      .innerJoin(schema.profiles, eq(schema.profiles.userId, schema.posts.authorId))
      .leftJoin(schema.services, eq(schema.services.id, schema.posts.serviceId))
      .where(eq(schema.posts.status, "published"))
      .orderBy(desc(schema.posts.createdAt))
      .limit(50);

    return NextResponse.json({
      posts: rows.map((r) => ({
        ...r,
        isOwner: r.authorId === session.user.id
      }))
    });
  } catch (err) {
    return handleApiError(err, "posts.list_failed");
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const session = await requireAuth(undefined, request.headers);
    const ipHash = extractClientIpHash(request);

    const ipLimit = await enforceRateLimit(`post:ip:${ipHash}`, { windowSeconds: 3600, max: 10 });
    if (!ipLimit.ok) return ipLimit.response;

    const userLimit = await enforceRateLimit(`post:user:${session.user.id}`, {
      windowSeconds: 3600,
      max: 5
    });
    if (!userLimit.ok) return userLimit.response;

    const parsed = await parseStrictJson(request, CreatePostSchema);
    if (!parsed.ok) return parsed.response;

    const db = getDb();
    let validServiceId: string | null = null;
    if (parsed.data.serviceId) {
      const [svc] = await db
        .select({ id: schema.services.id })
        .from(schema.services)
        .where(eq(schema.services.id, parsed.data.serviceId))
        .limit(1);
      if (!svc) {
        return NextResponse.json({ error: "Selected service not found" }, { status: 400 });
      }
      validServiceId = svc.id;
    }

    const cleanTitle = sanitizePlainText(parsed.data.title);
    const cleanBody = sanitizePlainText(parsed.data.body);
    const cleanProjectLabel = sanitizePlainText(parsed.data.projectLabel);
    const cleanSkills = parsed.data.skillsSummary
      .map((s) => sanitizePlainText(s))
      .filter(Boolean);

    if (cleanTitle.length < 3 || cleanBody.length < 10) {
      return NextResponse.json({ error: "Post content must contain valid text" }, { status: 400 });
    }

    const id = crypto.randomUUID();
    await db.insert(schema.posts).values({
      id,
      authorId: session.user.id,
      serviceId: validServiceId,
      title: cleanTitle,
      body: cleanBody,
      skillsSummary: cleanSkills,
      projectLabel: cleanProjectLabel,
      status: "published"
    });

    await db.insert(schema.activityEvents).values({
      id: crypto.randomUUID(),
      actorId: session.user.id,
      eventType: "post_created",
      summary: `${session.user.name} shared progress: ${cleanTitle}`,
      visibility: "global"
    });

    return NextResponse.json({ id, ok: true }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "posts.create_failed");
  }
}
