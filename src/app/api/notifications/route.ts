import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { withRlsContext } from "@/db";
import * as schema from "@/db/schema";
import { requireAuth } from "@/lib/auth/guards";
import { handleApiError, parseStrictJson } from "@/lib/security/http";

const MarkNotificationSchema = z
  .object({
    notificationId: z.string().min(1).max(100)
  })
  .strict();

export async function PATCH(request: Request): Promise<Response> {
  try {
    const session = await requireAuth(undefined, request.headers);
    const parsed = await parseStrictJson(request, MarkNotificationSchema);
    if (!parsed.ok) {
      return parsed.response;
    }

    await withRlsContext({ userId: session.user.id, role: session.user.role }, async (tx) => {
      await tx
        .update(schema.notifications)
        .set({ readAt: new Date() })
        .where(
          and(
            eq(schema.notifications.id, parsed.data.notificationId),
            eq(schema.notifications.userId, session.user.id)
          )
        );
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err, "notifications.mark_failed");
  }
}
