import { z } from "zod";

const SECRET_ENV_NAMES = [
  "DATABASE_URL",
  "DATABASE_ADMIN_URL",
  "AUTH_SECRET",
  "MFA_ENCRYPTION_KEY",
  "RESEND_API_KEY",
  "S3_ACCESS_KEY_ID",
  "S3_SECRET_ACCESS_KEY",
  "TURNSTILE_SECRET_KEY",
  "LYCA_API_KEY"
] as const;

const ALLOWED_PUBLIC_ENV_KEYS = new Set<string>([
  "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
  "NEXT_PUBLIC_ANALYTICS_DOMAIN"
]);

const SUSPICIOUS_PUBLIC_NAME_PATTERN =
  /(SECRET|TOKEN|PASSWORD|DATABASE|PRIVATE|CREDENTIAL|AUTH_KEY|API_KEY|ENCRYPTION)/i;

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DEBUG: z
    .enum(["true", "false"])
    .optional()
    .default("false")
    .transform((v) => v === "true"),
  APP_ORIGIN: z.string().url().default("http://localhost:3000"),
  ALLOWED_ORIGINS: z.string().default("http://localhost:3000"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  DATABASE_ADMIN_URL: z.string().optional(),
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),
  MFA_ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, "MFA_ENCRYPTION_KEY must be a 64-character hex string (32 bytes)"),
  EMAIL_PROVIDER: z.enum(["console", "resend"]).default("console"),
  EMAIL_FROM: z.string().email().default("no-reply@example.com"),
  RESEND_API_KEY: z.string().optional().default(""),
  ADMIN_NOTIFY_EMAIL: z.string().email().default("ops@example.com"),
  STORAGE_PROVIDER: z.enum(["local", "s3"]).default("local"),
  LOCAL_STORAGE_DIR: z.string().default(".storage"),
  S3_ENDPOINT: z.string().optional().default(""),
  S3_REGION: z.string().default("auto"),
  S3_BUCKET: z.string().optional().default(""),
  S3_ACCESS_KEY_ID: z.string().optional().default(""),
  S3_SECRET_ACCESS_KEY: z.string().optional().default(""),
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().optional().default(""),
  TURNSTILE_SECRET_KEY: z.string().optional().default(""),
  LYCA_PROVIDER: z.enum(["mock", "gemini", "openai", "anthropic"]).default("mock"),
  LYCA_API_KEY: z.string().optional().default(""),
  LYCA_MODEL: z.string().default("gemini-2.5-flash"),
  LYCA_DAILY_QUOTA: z.coerce.number().int().min(1).max(200).default(20),
  NEXT_PUBLIC_ANALYTICS_DOMAIN: z.string().optional().default("")
});

export type AppEnv = z.infer<typeof EnvSchema> & {
  allowedOriginsList: string[];
};

export function assertNoPublicSecretExposure(rawEnv: Record<string, string | undefined>): void {
  const secretValues = new Set<string>();
  for (const key of SECRET_ENV_NAMES) {
    const val = rawEnv[key]?.trim();
    if (val && val.length >= 8) {
      secretValues.add(val);
    }
  }

  for (const [key, value] of Object.entries(rawEnv)) {
    if (!key.startsWith("NEXT_PUBLIC_")) {
      continue;
    }
    if (!ALLOWED_PUBLIC_ENV_KEYS.has(key) && SUSPICIOUS_PUBLIC_NAME_PATTERN.test(key)) {
      throw new Error(`Security error: server-sensitive env name exposed via ${key}`);
    }
    const trimmed = value?.trim();
    if (trimmed && secretValues.has(trimmed)) {
      throw new Error(`Security error: secret value exposed in public env variable ${key}`);
    }
  }
}

let cachedEnv: AppEnv | null = null;

export function validateEnv(rawEnv: Record<string, string | undefined> = process.env): AppEnv {
  assertNoPublicSecretExposure(rawEnv);

  const parsed = EnvSchema.safeParse({
    NODE_ENV: rawEnv.NODE_ENV,
    DEBUG: rawEnv.DEBUG,
    APP_ORIGIN: rawEnv.APP_ORIGIN,
    ALLOWED_ORIGINS: rawEnv.ALLOWED_ORIGINS,
    DATABASE_URL: rawEnv.DATABASE_URL,
    DATABASE_ADMIN_URL: rawEnv.DATABASE_ADMIN_URL,
    AUTH_SECRET: rawEnv.AUTH_SECRET,
    MFA_ENCRYPTION_KEY: rawEnv.MFA_ENCRYPTION_KEY,
    EMAIL_PROVIDER: rawEnv.EMAIL_PROVIDER,
    EMAIL_FROM: rawEnv.EMAIL_FROM,
    RESEND_API_KEY: rawEnv.RESEND_API_KEY,
    ADMIN_NOTIFY_EMAIL: rawEnv.ADMIN_NOTIFY_EMAIL,
    STORAGE_PROVIDER: rawEnv.STORAGE_PROVIDER,
    LOCAL_STORAGE_DIR: rawEnv.LOCAL_STORAGE_DIR,
    S3_ENDPOINT: rawEnv.S3_ENDPOINT,
    S3_REGION: rawEnv.S3_REGION,
    S3_BUCKET: rawEnv.S3_BUCKET,
    S3_ACCESS_KEY_ID: rawEnv.S3_ACCESS_KEY_ID,
    S3_SECRET_ACCESS_KEY: rawEnv.S3_SECRET_ACCESS_KEY,
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: rawEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
    TURNSTILE_SECRET_KEY: rawEnv.TURNSTILE_SECRET_KEY,
    LYCA_PROVIDER: rawEnv.LYCA_PROVIDER,
    LYCA_API_KEY: rawEnv.LYCA_API_KEY,
    LYCA_MODEL: rawEnv.LYCA_MODEL,
    LYCA_DAILY_QUOTA: rawEnv.LYCA_DAILY_QUOTA,
    NEXT_PUBLIC_ANALYTICS_DOMAIN: rawEnv.NEXT_PUBLIC_ANALYTICS_DOMAIN
  });

  if (!parsed.success) {
    const issueSummary = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment configuration: ${issueSummary}`);
  }

  const data = parsed.data;
  if (data.NODE_ENV === "production" && data.DEBUG) {
    throw new Error("Security error: DEBUG must be false in production");
  }
  if (data.EMAIL_PROVIDER === "resend" && !data.RESEND_API_KEY) {
    throw new Error("Invalid environment configuration: RESEND_API_KEY is required when EMAIL_PROVIDER=resend");
  }
  if (data.STORAGE_PROVIDER === "s3" && (!data.S3_BUCKET || !data.S3_ACCESS_KEY_ID || !data.S3_SECRET_ACCESS_KEY)) {
    throw new Error("Invalid environment configuration: S3 credentials and bucket are required when STORAGE_PROVIDER=s3");
  }
  if (data.LYCA_PROVIDER !== "mock" && !data.LYCA_API_KEY) {
    throw new Error("Invalid environment configuration: LYCA_API_KEY is required for live LYCA_PROVIDER");
  }

  const allowedOriginsList = data.ALLOWED_ORIGINS.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  for (const origin of allowedOriginsList) {
    if (origin === "*") {
      throw new Error("Security error: wildcard '*' is forbidden in ALLOWED_ORIGINS");
    }
    new URL(origin);
  }

  return {
    ...data,
    allowedOriginsList
  };
}

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = validateEnv(process.env);
  }
  return cachedEnv;
}

export function resetEnvCacheForTests(): void {
  cachedEnv = null;
}

export { SECRET_ENV_NAMES };
