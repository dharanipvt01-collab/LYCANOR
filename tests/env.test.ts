import { describe, expect, it } from "vitest";
import { assertNoPublicSecretExposure, validateEnv } from "@/lib/env";

const VALID_BASE_ENV: Record<string, string> = {
  NODE_ENV: "production",
  DEBUG: "false",
  APP_ORIGIN: "https://lycanor.example.com",
  ALLOWED_ORIGINS: "https://lycanor.example.com",
  DATABASE_URL: "postgresql://lycanor_app:secret@db.example.com:5432/lycanor?sslmode=require",
  AUTH_SECRET: "a".repeat(48),
  MFA_ENCRYPTION_KEY: "0123456789abcdef".repeat(4),
  EMAIL_PROVIDER: "console",
  EMAIL_FROM: "no-reply@example.com",
  ADMIN_NOTIFY_EMAIL: "ops@example.com",
  STORAGE_PROVIDER: "s3",
  S3_BUCKET: "lycanor-private",
  S3_ACCESS_KEY_ID: "access-key-id",
  S3_SECRET_ACCESS_KEY: "super-secret-storage-key",
  LYCA_PROVIDER: "mock"
};

describe("Environment validation and secret protection", () => {
  it("accepts a valid production environment configuration", () => {
    const env = validateEnv(VALID_BASE_ENV);
    expect(env.DEBUG).toBe(false);
    expect(env.allowedOriginsList).toEqual(["https://lycanor.example.com"]);
  });

  it("rejects DEBUG=true in production", () => {
    expect(() =>
      validateEnv({
        ...VALID_BASE_ENV,
        DEBUG: "true"
      })
    ).toThrow(/DEBUG must be false in production/);
  });

  it("rejects short AUTH_SECRET and malformed MFA_ENCRYPTION_KEY", () => {
    expect(() =>
      validateEnv({
        ...VALID_BASE_ENV,
        AUTH_SECRET: "too-short"
      })
    ).toThrow(/AUTH_SECRET/);

    expect(() =>
      validateEnv({
        ...VALID_BASE_ENV,
        MFA_ENCRYPTION_KEY: "not-hex"
      })
    ).toThrow(/MFA_ENCRYPTION_KEY/);
  });

  it("rejects wildcard '*' in ALLOWED_ORIGINS", () => {
    expect(() =>
      validateEnv({
        ...VALID_BASE_ENV,
        ALLOWED_ORIGINS: "*"
      })
    ).toThrow(/wildcard/i);
  });

  it("rejects NEXT_PUBLIC_ exposure of secret names or secret values", () => {
    expect(() =>
      assertNoPublicSecretExposure({
        ...VALID_BASE_ENV,
        NEXT_PUBLIC_AUTH_SECRET: "anything"
      })
    ).toThrow(/NEXT_PUBLIC_AUTH_SECRET/);

    expect(() =>
      assertNoPublicSecretExposure({
        ...VALID_BASE_ENV,
        NEXT_PUBLIC_CUSTOM_SETTING: VALID_BASE_ENV.AUTH_SECRET
      })
    ).toThrow(/secret value exposed/i);
  });
});
