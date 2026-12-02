import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
import { requireAuth } from "@/lib/auth/guards";
import { handleApiError } from "@/lib/security/http";
import { enforceRateLimit, extractClientIpHash } from "@/lib/security/rate-limit";
import {
  storePrivateUpload,
  UploadValidationError,
  validateUploadBytes
} from "@/lib/storage";

const PurposeSchema = z.enum(["avatar", "final_video", "task_submission"]);

export async function POST(request: Request): Promise<Response> {
  try {
    const session = await requireAuth(undefined, request.headers);
    const ipHash = extractClientIpHash(request);

    const ipLimit = await enforceRateLimit(`upload:ip:${ipHash}`, {
      windowSeconds: 300,
      max: 20
    });
    if (!ipLimit.ok) {
      return ipLimit.response;
    }
    const userLimit = await enforceRateLimit(`upload:user:${session.user.id}`, {
      windowSeconds: 300,
      max: 15
    });
    if (!userLimit.ok) {
      return userLimit.response;
    }

    const formData = await request.formData();
    const purposeParsed = PurposeSchema.safeParse(formData.get("purpose"));
    if (!purposeParsed.success) {
      return NextResponse.json({ error: "Invalid upload purpose" }, { status: 400 });
    }

    const fileEntry = formData.get("file");
    if (!(fileEntry instanceof File)) {
      return NextResponse.json({ error: "File is required" }, { status: 400 });
    }

    const arrayBuffer = await fileEntry.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);

    const validated = await validateUploadBytes({
      purpose: purposeParsed.data,
      bytes,
      declaredMime: fileEntry.type || undefined
    });

    const stored = await storePrivateUpload({
      purpose: purposeParsed.data,
      bytes,
      ext: validated.ext,
      mimeType: validated.mimeType
    });

    const id = crypto.randomUUID();
    await getDb().insert(schema.uploadedFiles).values({
      id,
      ownerId: session.user.id,
      storageKey: stored.storageKey,
      mimeType: validated.mimeType,
      sizeBytes: validated.sizeBytes,
      purpose: purposeParsed.data
    });

    return NextResponse.json(
      {
        id,
        mimeType: validated.mimeType,
        sizeBytes: validated.sizeBytes,
        purpose: purposeParsed.data,
        viewUrl: `/api/uploads/${id}`
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof UploadValidationError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return handleApiError(err, "uploads.create_failed");
  }
}
