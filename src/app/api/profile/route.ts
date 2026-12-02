import { NextResponse } from "next/server";
import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, withRlsContext } from "@/db";
import * as schema from "@/db/schema";
import { requireAuth } from "@/lib/auth/guards";
import { ensureCatalogSeeded } from "@/lib/domain/bootstrap";
import { handleApiError, parseStrictJson } from "@/lib/security/http";
import { sanitizePlainText } from "@/lib/security/sanitize";

const UpdateProfileSchema = z
  .object({
    displayName: z.string().trim().min(2).max(100),
    headline: z.string().trim().max(160).default(""),
    bio: z.string().trim().max(1200).default(""),
    primaryServiceId: z.string().min(1).max(100).nullable().optional(),
    avatarFileId: z.string().min(1).max(100).nullable().optional(),
    finalProjectTitle: z.string().trim().max(140).default(""),
    finalProjectSummary: z.string().trim().max(1500).default(""),
    finalProjectVideoId: z.string().min(1).max(100).nullable().optional()
  })
  .strict();

export async function GET(request: Request): Promise<Response> {
  try {
    const session = await requireAuth(undefined, request.headers);
    await ensureCatalogSeeded();
    const db = getDb();

    const [profile] = await db
      .select()
      .from(schema.profiles)
      .where(eq(schema.profiles.userId, session.user.id))
      .limit(1);

    const skills = await db
      .select({
        id: schema.userSkills.id,
        skillId: schema.skills.id,
        skillName: schema.skills.name,
        category: schema.skills.category,
        verificationStatus: schema.userSkills.verificationStatus,
        evidenceNote: schema.userSkills.evidenceNote,
        verifiedAt: schema.userSkills.verifiedAt
      })
      .from(schema.userSkills)
      .innerJoin(schema.skills, eq(schema.skills.id, schema.userSkills.skillId))
      .where(eq(schema.userSkills.userId, session.user.id));

    const allSkills = await db.select().from(schema.skills).orderBy(asc(schema.skills.name));
    const allServices = await db
      .select({ id: schema.services.id, title: schema.services.title })
      .from(schema.services)
      .where(eq(schema.services.isActive, true));

    const logs = await withRlsContext({ userId: session.user.id, role: session.user.role }, (tx) =>
      tx
        .select()
        .from(schema.dailyLearningLogs)
        .where(eq(schema.dailyLearningLogs.userId, session.user.id))
        .orderBy(desc(schema.dailyLearningLogs.logDate), desc(schema.dailyLearningLogs.createdAt))
        .limit(30)
    );

    const targetServiceId = profile?.primaryServiceId ?? null;
    const roadmapRows = targetServiceId
      ? await db
          .select()
          .from(schema.roadmaps)
          .where(and(eq(schema.roadmaps.serviceId, targetServiceId), eq(schema.roadmaps.isPublished, true)))
          .limit(1)
      : await db.select().from(schema.roadmaps).where(eq(schema.roadmaps.isPublished, true)).limit(1);

    const activeRoadmap = roadmapRows[0] ?? null;
    let roadmapDetail: {
      id: string;
      title: string;
      description: string;
      steps: Array<{
        id: string;
        orderIndex: number;
        title: string;
        description: string;
        estimatedMinutes: number;
        status: string;
      }>;
    } | null = null;

    if (activeRoadmap) {
      const steps = await db
        .select()
        .from(schema.roadmapSteps)
        .where(eq(schema.roadmapSteps.roadmapId, activeRoadmap.id))
        .orderBy(asc(schema.roadmapSteps.orderIndex));

      const progressRows = await withRlsContext(
        { userId: session.user.id, role: session.user.role },
        (tx) =>
          tx
            .select()
            .from(schema.userRoadmapProgress)
            .where(
              and(
                eq(schema.userRoadmapProgress.userId, session.user.id),
                eq(schema.userRoadmapProgress.roadmapId, activeRoadmap.id)
              )
            )
      );
      const map = new Map(progressRows.map((p) => [p.stepId, p.status]));
      roadmapDetail = {
        id: activeRoadmap.id,
        title: activeRoadmap.title,
        description: activeRoadmap.description,
        steps: steps.map((s) => ({
          id: s.id,
          orderIndex: s.orderIndex,
          title: s.title,
          description: s.description,
          estimatedMinutes: s.estimatedMinutes,
          status: map.get(s.id) ?? "pending"
        }))
      };
    }

    return NextResponse.json({
      profile: profile ?? {
        userId: session.user.id,
        displayName: session.user.name,
        headline: "",
        bio: "",
        avatarFileId: null,
        primaryServiceId: null,
        finalProjectTitle: "",
        finalProjectSummary: "",
        finalProjectVideoId: null
      },
      userSkills: skills,
      availableSkills: allSkills,
      services: allServices,
      logs,
      roadmap: roadmapDetail
    });
  } catch (err) {
    return handleApiError(err, "profile.get_failed");
  }
}

export async function PATCH(request: Request): Promise<Response> {
  try {
    const session = await requireAuth(undefined, request.headers);
    const parsed = await parseStrictJson(request, UpdateProfileSchema);
    if (!parsed.ok) return parsed.response;

    const db = getDb();

    if (parsed.data.avatarFileId) {
      const [file] = await db
        .select()
        .from(schema.uploadedFiles)
        .where(
          and(
            eq(schema.uploadedFiles.id, parsed.data.avatarFileId),
            eq(schema.uploadedFiles.ownerId, session.user.id),
            eq(schema.uploadedFiles.purpose, "avatar")
          )
        )
        .limit(1);
      if (!file) {
        return NextResponse.json({ error: "Invalid avatar file" }, { status: 400 });
      }
    }

    if (parsed.data.finalProjectVideoId) {
      const [file] = await db
        .select()
        .from(schema.uploadedFiles)
        .where(
          and(
            eq(schema.uploadedFiles.id, parsed.data.finalProjectVideoId),
            eq(schema.uploadedFiles.ownerId, session.user.id),
            eq(schema.uploadedFiles.purpose, "final_video")
          )
        )
        .limit(1);
      if (!file) {
        return NextResponse.json({ error: "Invalid explanation video file" }, { status: 400 });
      }
    }

    const cleanDisplayName = sanitizePlainText(parsed.data.displayName);
    if (cleanDisplayName.length < 2) {
      return NextResponse.json({ error: "Valid display name is required" }, { status: 400 });
    }

    await db
      .insert(schema.profiles)
      .values({
        userId: session.user.id,
        displayName: cleanDisplayName,
        headline: sanitizePlainText(parsed.data.headline),
        bio: sanitizePlainText(parsed.data.bio),
        primaryServiceId: parsed.data.primaryServiceId ?? null,
        avatarFileId: parsed.data.avatarFileId ?? null,
        finalProjectTitle: sanitizePlainText(parsed.data.finalProjectTitle),
        finalProjectSummary: sanitizePlainText(parsed.data.finalProjectSummary),
        finalProjectVideoId: parsed.data.finalProjectVideoId ?? null,
        updatedAt: new Date()
      })
      .onConflictDoUpdate({
        target: schema.profiles.userId,
        set: {
          displayName: cleanDisplayName,
          headline: sanitizePlainText(parsed.data.headline),
          bio: sanitizePlainText(parsed.data.bio),
          primaryServiceId: parsed.data.primaryServiceId ?? null,
          ...(parsed.data.avatarFileId !== undefined ? { avatarFileId: parsed.data.avatarFileId } : {}),
          finalProjectTitle: sanitizePlainText(parsed.data.finalProjectTitle),
          finalProjectSummary: sanitizePlainText(parsed.data.finalProjectSummary),
          ...(parsed.data.finalProjectVideoId !== undefined
            ? { finalProjectVideoId: parsed.data.finalProjectVideoId }
            : {}),
          updatedAt: new Date()
        }
      });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err, "profile.update_failed");
  }
}
