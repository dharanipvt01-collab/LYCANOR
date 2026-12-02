import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "@/db/schema";
import { resetDatabaseForTests, setTestDatabaseForTests } from "@/db";
import { resetAuthForTests } from "@/lib/auth";
import { clearTestEmailOutbox } from "@/lib/email";
import { resetEnvCacheForTests } from "@/lib/env";

export interface TestDbContext {
  pglite: PGlite;
  db: ReturnType<typeof drizzle<typeof schema>>;
  cleanup: () => Promise<void>;
}

export function applyTestEnv(): void {
  process.env = {
    ...process.env,
    NODE_ENV: "test",
    DEBUG: "false",
    APP_ORIGIN: "http://localhost:3000",
    ALLOWED_ORIGINS: "http://localhost:3000",
    DATABASE_URL: "postgresql://test_app:test_pass@localhost:5432/lycanor_test",
    AUTH_SECRET: "test_only_auth_secret_at_least_32_characters_0001",
    MFA_ENCRYPTION_KEY: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    EMAIL_PROVIDER: "console",
    EMAIL_FROM: "no-reply@example.com",
    ADMIN_NOTIFY_EMAIL: "ops@example.com",
    STORAGE_PROVIDER: "local",
    LOCAL_STORAGE_DIR: ".storage",
    LYCA_PROVIDER: "mock",
    LYCA_DAILY_QUOTA: "20"
  };
  resetEnvCacheForTests();
}

export async function createTestDatabase(): Promise<TestDbContext> {
  applyTestEnv();
  resetAuthForTests();
  clearTestEmailOutbox();

  const pglite = new PGlite();
  const migrationFiles = fs
    .readdirSync(path.resolve(process.cwd(), "drizzle"))
    .filter((file) => file.endsWith(".sql"))
    .sort();

  for (const file of migrationFiles) {
    const sqlText = fs.readFileSync(path.resolve(process.cwd(), "drizzle", file), "utf8");
    const statements = sqlText
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter(Boolean);
    for (const stmt of statements) {
      await pglite.exec(stmt);
    }
  }

  const rlsSql = fs.readFileSync(path.resolve(process.cwd(), "scripts", "rls.sql"), "utf8");
  await pglite.exec(rlsSql);

  const db = drizzle(pglite, { schema });
  setTestDatabaseForTests(db, async (statement, params = []) => {
    const res = await pglite.query<Record<string, unknown>>(statement, params);
    return { rows: res.rows };
  });

  return {
    pglite,
    db,
    cleanup: async () => {
      resetAuthForTests();
      resetDatabaseForTests();
      clearTestEmailOutbox();
      await pglite.close();
    }
  };
}
