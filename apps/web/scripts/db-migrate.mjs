// Apply db/migrations/*.sql in order, once each, then seed the demo account.
// Runs on every Vercel build (see apps/web/vercel.json). Skips cleanly when no database
// URL is configured, so local builds without Postgres still work.
//
// Uses DATABASE_URL_UNPOOLED when present (direct connection, better for DDL),
// otherwise DATABASE_URL.
import { randomBytes, scryptSync } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const here = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(here, "../../../db/migrations");

const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!connectionString) {
  console.log("[db-migrate] No DATABASE_URL set; skipping migrations.");
  process.exit(0);
}

const DEFAULT_ORGANIZATION_ID = "3f2504e0-4f89-11d3-9a0c-0305e82c3301";
const DEMO = {
  id: "8b1e3c44-91a1-4f5b-b0f4-2135a4b10001",
  email: "ceo@meralco-blackstart.ph",
  fullName: "Elena Reyes-Santos",
  role: "CEO Portfolio View",
  password: "Blackstart!2026",
};

function hashPassword(password) {
  const saltHex = randomBytes(16).toString("hex");
  const derived = scryptSync(password, saltHex, 64).toString("hex");
  return `scrypt$${saltHex}$${derived}`;
}

const client = new pg.Client({ connectionString, connectionTimeoutMillis: 15_000 });

async function main() {
  await client.connect();
  // Serialize concurrent builds (e.g. preview + production) on one advisory lock.
  await client.query("SELECT pg_advisory_lock(727274)");
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.schema_migrations (
        name text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )`);
    const applied = new Set(
      (await client.query("SELECT name FROM public.schema_migrations")).rows.map((r) => r.name),
    );

    const files = readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
    for (const file of files) {
      if (applied.has(file)) {
        continue;
      }
      const sql = readFileSync(path.join(migrationsDir, file), "utf8");
      console.log(`[db-migrate] applying ${file}`);
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO public.schema_migrations (name) VALUES ($1)", [file]);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw new Error(`Migration ${file} failed: ${error.message}`);
      }
    }

    // Demo account for the presentation. Idempotent; an existing password is never overwritten.
    if (process.env.BLACKSTART_SEED_DEMO_USER !== "false") {
      await client.query("BEGIN");
      await client.query("SELECT set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ organization_id: DEFAULT_ORGANIZATION_ID }),
      ]);
      const result = await client.query(
        `INSERT INTO public.users
           (id, organization_id, email, full_name, password_hash, role, is_org_admin, email_verified_at)
         VALUES ($1, $2, $3, $4, $5, $6, true, now())
         ON CONFLICT (email) DO NOTHING`,
        [DEMO.id, DEFAULT_ORGANIZATION_ID, DEMO.email, DEMO.fullName, hashPassword(DEMO.password), DEMO.role],
      );
      await client.query("COMMIT");
      if (result.rowCount === 1) {
        console.log("[db-migrate] seeded demo account");
      }
    }
    console.log("[db-migrate] database is up to date");
  } finally {
    await client.query("SELECT pg_advisory_unlock(727274)").catch(() => undefined);
  }
}

main()
  .then(() => client.end())
  .catch(async (error) => {
    console.error(`[db-migrate] ${error.message}`);
    await client.end().catch(() => undefined);
    process.exit(1);
  });
