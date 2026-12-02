import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_ADMIN_URL || process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_ADMIN_URL or DATABASE_URL must be set to run migrations");
  }

  const pool = new Pool({ connectionString });
  try {
    const db = drizzle(pool);
    await migrate(db, { migrationsFolder: path.resolve(process.cwd(), "drizzle") });

    const rlsSqlPath = path.resolve(process.cwd(), "scripts", "rls.sql");
    const rlsSql = fs.readFileSync(rlsSqlPath, "utf8");
    await pool.query(rlsSql);

    console.log("Database migrations and RLS policies applied successfully.");
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Migration failed:", err instanceof Error ? err.message : "Unknown error");
  process.exit(1);
});
