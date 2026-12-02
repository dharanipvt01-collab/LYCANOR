import { drizzle as drizzleNodePg, type NodePgDatabase } from "drizzle-orm/node-postgres";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { Pool } from "pg";
import { sql } from "drizzle-orm";
import * as schema from "./schema";
import { getEnv } from "@/lib/env";

export type AppDatabase = NodePgDatabase<typeof schema> | PgliteDatabase<typeof schema>;

let poolInstance: Pool | null = null;
let dbInstance: AppDatabase | null = null;
let rawExecutor: ((statement: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>) | null = null;

function createPgPool(): Pool {
  const env = getEnv();
  const useTls =
    env.NODE_ENV === "production" ||
    env.DATABASE_URL.includes("sslmode=require") ||
    env.DATABASE_URL.includes("sslmode=verify-full");

  return new Pool({
    connectionString: env.DATABASE_URL,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ...(useTls ? { ssl: { rejectUnauthorized: true } } : {})
  });
}

export function getDb(): AppDatabase {
  if (!dbInstance) {
    poolInstance = createPgPool();
    dbInstance = drizzleNodePg(poolInstance, { schema });
    rawExecutor = async (statement: string, params: unknown[] = []) => {
      const result = await poolInstance!.query(statement, params);
      return { rows: result.rows as Record<string, unknown>[] };
    };
  }
  return dbInstance;
}

export async function executeRawSql(
  statement: string,
  params: unknown[] = []
): Promise<{ rows: Record<string, unknown>[] }> {
  getDb();
  if (!rawExecutor) {
    throw new Error("Database executor is not initialized");
  }
  return rawExecutor(statement, params);
}

export function setTestDatabaseForTests(
  testDb: PgliteDatabase<typeof schema>,
  executor: (statement: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>
): void {
  dbInstance = testDb;
  rawExecutor = executor;
}

export function resetDatabaseForTests(): void {
  dbInstance = null;
  rawExecutor = null;
  if (poolInstance) {
    void poolInstance.end();
    poolInstance = null;
  }
}

export async function withRlsContext<T>(
  ctx: { userId?: string | null; role?: string | null; context?: string },
  fn: (tx: AppDatabase) => Promise<T>
): Promise<T> {
  const db = getDb();
  return db.transaction(async (tx) => {
    const uid = ctx.userId ?? "";
    const role = ctx.role ?? "anonymous";
    const appContext = ctx.context ?? "app";
    await tx.execute(sql`SELECT set_config('app.user_id', ${uid}, true)`);
    await tx.execute(sql`SELECT set_config('app.user_role', ${role}, true)`);
    await tx.execute(sql`SELECT set_config('app.context', ${appContext}, true)`);
    return fn(tx as unknown as AppDatabase);
  });
}
