import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { withRlsContext } from "@/db";
import * as schema from "@/db/schema";
import { requireAuth } from "@/lib/auth/guards";
import {
  consumeLycaDailyQuota,
  generateLycaReply,
  getLycaQuotaStatus,
  loadReadOnlyLycaContext
} from "@/lib/lyca/service";
import { handleApiError, parseStrictJson } from "@/lib/security/http";
import { enforceRateLimit, extractClientIpHash } from "@/lib/security/rate-limit";
import { sanitizePlainText } from "@/lib/security/sanitize";

const LycaChatSchema = z
  .object({
    topicType: z.enum(["roadmap", "concept", "task_breakdown"]),
    message: z.string().trim().min(3, "Enter a question for Lyca").max(1000),
    taskId: z.string().min(1).max(100).optional().nullable()
  })
  .strict();

export async function GET(request: Request): Promise<Response> {
  try {
    const session = await requireAuth(undefined, request.headers);
    const ipHash = extractClientIpHash(request);

    const ipLimit = await enforceRateLimit(`lyca:get:ip:${ipHash}`, {
      windowSeconds: 60,
      max: 30
    });
    if (!ipLimit.ok) return ipLimit.response;

    const userLimit = await enforceRateLimit(`lyca:get:user:${session.user.id}`, {
      windowSeconds: 60,
      max: 20
    });
    if (!userLimit.ok) return userLimit.response;

    const quota = await getLycaQuotaStatus(session.user.id);

    const historyAndTasks = await withRlsContext(
      { userId: session.user.id, role: session.user.role },
      async (tx) => {
        const messages = await tx
          .select({
            id: schema.lycaMessages.id,
            role: schema.lycaMessages.role,
            topicType: schema.lycaMessages.topicType,
            content: schema.lycaMessages.content,
            createdAt: schema.lycaMessages.createdAt
          })
          .from(schema.lycaMessages)
          .where(eq(schema.lycaMessages.userId, session.user.id))
          .orderBy(desc(schema.lycaMessages.createdAt))
          .limit(30);

        const memberships = await tx
          .select({ projectId: schema.projectMembers.projectId })
          .from(schema.projectMembers)
          .where(eq(schema.projectMembers.userId, session.user.id));

        const projectIds = memberships.map((m) => m.projectId);
        const tasks =
          projectIds.length > 0
            ? await tx
                .select({
                  id: schema.projectTasks.id,
                  title: schema.projectTasks.title,
                  status: schema.projectTasks.status
                })
                .from(schema.projectTasks)
                .where(inArray(schema.projectTasks.projectId, projectIds))
                .limit(40)
            : [];

        return { messages: messages.reverse(), tasks };
      }
    );

    return NextResponse.json({
      quota,
      messages: historyAndTasks.messages,
      assignedTasks: historyAndTasks.tasks
    });
  } catch (err) {
    return handleApiError(err, "lyca.get_failed");
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const session = await requireAuth(undefined, request.headers);
    const ipHash = extractClientIpHash(request);

    const ipLimit = await enforceRateLimit(`lyca:post:ip:${ipHash}`, {
      windowSeconds: 300,
      max: 30
    });
    if (!ipLimit.ok) return ipLimit.response;

    const userLimit = await enforceRateLimit(`lyca:post:user:${session.user.id}`, {
      windowSeconds: 300,
      max: 15
    });
    if (!userLimit.ok) return userLimit.response;

    const parsed = await parseStrictJson(request, LycaChatSchema);
    if (!parsed.ok) return parsed.response;

    const cleanPrompt = sanitizePlainText(parsed.data.message);
    if (cleanPrompt.length < 3) {
      return NextResponse.json({ error: "Please enter a valid question" }, { status: 400 });
    }

    const contextResult = await loadReadOnlyLycaContext({
      userId: session.user.id,
      userRole: session.user.role,
      taskId: parsed.data.taskId ?? undefined
    });
    if (!contextResult.ok) {
      return NextResponse.json({ error: contextResult.error }, { status: 403 });
    }

    const quota = await consumeLycaDailyQuota(session.user.id);
    if (!quota.allowed) {
      return NextResponse.json(
        {
          error: `Daily Lyca limit reached (${quota.limit} requests per day). Try again tomorrow.`
        },
        { status: 429 }
      );
    }

    const reply = await generateLycaReply({
      topicType: parsed.data.topicType,
      userMessage: cleanPrompt,
      context: contextResult.context
    });

    await withRlsContext({ userId: session.user.id, role: session.user.role }, async (tx) => {
      await tx.insert(schema.lycaMessages).values([
        {
          id: crypto.randomUUID(),
          userId: session.user.id,
          role: "user",
          topicType: parsed.data.topicType,
          content: cleanPrompt
        },
        {
          id: crypto.randomUUID(),
          userId: session.user.id,
          role: "assistant",
          topicType: parsed.data.topicType,
          content: reply
        }
      ]);
    });

    return NextResponse.json({
      reply,
      quota: {
        used: quota.used,
        limit: quota.limit,
        remaining: quota.remaining
      }
    });
  } catch (err) {
    return handleApiError(err, "lyca.chat_failed");
  }
}
