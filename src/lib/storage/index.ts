import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { fileTypeFromBuffer } from "file-type";
import { getEnv } from "@/lib/env";

export type UploadPurpose = "avatar" | "final_video" | "task_submission";

interface PurposePolicy {
  maxBytes: number;
  allowedMimes: ReadonlySet<string>;
}

const UPLOAD_POLICIES: Record<UploadPurpose, PurposePolicy> = {
  avatar: {
    maxBytes: 5 * 1024 * 1024,
    allowedMimes: new Set(["image/jpeg", "image/png", "image/webp"])
  },
  final_video: {
    maxBytes: 50 * 1024 * 1024,
    allowedMimes: new Set(["video/mp4", "video/webm"])
  },
  task_submission: {
    maxBytes: 25 * 1024 * 1024,
    allowedMimes: new Set([
      "application/pdf",
      "image/png",
      "image/jpeg",
      "image/webp",
      "application/zip"
    ])
  }
};

export class UploadValidationError extends Error {
  constructor(message: string) {
    super(message);
  }
}

function getS3Client(): S3Client {
  const env = getEnv();
  return new S3Client({
    region: env.S3_REGION || "auto",
    ...(env.S3_ENDPOINT ? { endpoint: env.S3_ENDPOINT } : {}),
    credentials: {
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY
    }
  });
}

function resolveSafeLocalPath(storageKey: string): string {
  const env = getEnv();
  const baseDir = path.resolve(process.cwd(), env.LOCAL_STORAGE_DIR);
  const resolved = path.resolve(baseDir, storageKey);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new UploadValidationError("Invalid storage path");
  }
  return resolved;
}

export async function validateUploadBytes(params: {
  purpose: UploadPurpose;
  bytes: Uint8Array;
  declaredMime?: string;
}): Promise<{ mimeType: string; ext: string; sizeBytes: number }> {
  const policy = UPLOAD_POLICIES[params.purpose];
  if (params.bytes.byteLength === 0) {
    throw new UploadValidationError("Uploaded file is empty");
  }
  if (params.bytes.byteLength > policy.maxBytes) {
    throw new UploadValidationError(
      `File exceeds maximum allowed size (${Math.round(policy.maxBytes / (1024 * 1024))} MB)`
    );
  }

  // Reject plain-text / markup / SVG payloads upfront regardless of extension
  const headText = Buffer.from(params.bytes.subarray(0, 256)).toString("utf8").trimStart().toLowerCase();
  if (
    headText.startsWith("<svg") ||
    headText.startsWith("<!doctype") ||
    headText.startsWith("<html") ||
    headText.startsWith("<script")
  ) {
    throw new UploadValidationError("Active HTML or SVG content is not allowed");
  }

  const detected = await fileTypeFromBuffer(params.bytes);
  if (!detected || !policy.allowedMimes.has(detected.mime)) {
    throw new UploadValidationError("File content type is not allowed for this upload purpose");
  }

  // Note: browsers sometimes label zip as application/x-zip-compressed; normalize check
  if (params.declaredMime && params.declaredMime !== "application/octet-stream") {
    const normalizedDeclared =
      params.declaredMime === "application/x-zip-compressed"
        ? "application/zip"
        : params.declaredMime;
    if (normalizedDeclared !== detected.mime && !(detected.mime === "video/mp4" && normalizedDeclared === "video/mp4")) {
      throw new UploadValidationError("Declared file type does not match actual file contents");
    }
  }

  return {
    mimeType: detected.mime,
    ext: detected.ext,
    sizeBytes: params.bytes.byteLength
  };
}

export async function storePrivateUpload(params: {
  purpose: UploadPurpose;
  bytes: Uint8Array;
  ext: string;
  mimeType: string;
}): Promise<{ storageKey: string }> {
  const env = getEnv();
  const storageKey = `${params.purpose}/${crypto.randomUUID()}.${params.ext}`;

  if (env.STORAGE_PROVIDER === "local") {
    if (env.NODE_ENV === "production") {
      throw new Error("Local storage provider is forbidden in production");
    }
    const targetPath = resolveSafeLocalPath(storageKey);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, params.bytes);
    return { storageKey };
  }

  const s3 = getS3Client();
  await s3.send(
    new PutObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: storageKey,
      Body: params.bytes,
      ContentType: params.mimeType,
      ACL: "private"
    })
  );
  return { storageKey };
}

export async function getPrivateUploadAccess(params: {
  storageKey: string;
  mimeType: string;
  asAttachment: boolean;
}): Promise<{ mode: "redirect"; url: string } | { mode: "buffer"; buffer: Buffer }> {
  const env = getEnv();
  if (env.STORAGE_PROVIDER === "local") {
    const targetPath = resolveSafeLocalPath(params.storageKey);
    const buffer = await fs.readFile(targetPath);
    return { mode: "buffer", buffer };
  }

  const s3 = getS3Client();
  const url = await getSignedUrl(
    s3,
    new GetObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: params.storageKey,
      ResponseContentType: params.mimeType,
      ResponseContentDisposition: params.asAttachment ? "attachment" : "inline"
    }),
    { expiresIn: 60 }
  );
  return { mode: "redirect", url };
}

export async function deletePrivateUploadObject(storageKey: string): Promise<void> {
  const env = getEnv();
  if (env.STORAGE_PROVIDER === "local") {
    try {
      const targetPath = resolveSafeLocalPath(storageKey);
      await fs.unlink(targetPath);
    } catch {
      // Ignore already-removed file during purge
    }
    return;
  }

  const s3 = getS3Client();
  await s3.send(
    new DeleteObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: storageKey
    })
  );
}
