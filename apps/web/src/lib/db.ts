import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { z } from "zod";
import { getServerEnv } from "@/lib/env";

/**
 * PostgreSQL access layer.
 *
 * Every query runs inside a transaction that first drops to the `blackstart_app` role
 * (NOBYPASSRLS, created by migration 005) and sets the tenant claim, so row-level
 * security applies even when the connection's login role could bypass it.
 * When DATABASE_URL is not set (local development without Postgres), callers fall back
 * to their in-memory behaviour via `isDatabaseConfigured()`.
 */

const APP_ROLE = "blackstart_app";

const globalForDb = globalThis as typeof globalThis & {
  __blackstartPgPool?: Pool;
};

export function isDatabaseConfigured(): boolean {
  const url = getServerEnv().DATABASE_URL;
  return url !== undefined && url.trim().length > 0;
}

function getPool(): Pool {
  if (globalForDb.__blackstartPgPool !== undefined) {
    return globalForDb.__blackstartPgPool;
  }
  const env = getServerEnv();
  if (env.DATABASE_URL === undefined || env.DATABASE_URL.trim().length === 0) {
    throw new Error("DATABASE_URL is not configured.");
  }
  const pool = new Pool({
    connectionString: env.DATABASE_URL,
    // Serverless functions each hold their own pool; keep it small.
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 8_000,
  });
  // An idle client erroring (e.g. the server closed it) must not crash the process.
  pool.on("error", () => undefined);
  globalForDb.__blackstartPgPool = pool;
  return pool;
}

const OrgIdSchema = z.uuid();

async function runInTransaction<T>(
  setup: (client: PoolClient) => Promise<void>,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query(`SET LOCAL ROLE ${APP_ROLE}`);
    await setup(client);
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error: unknown) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Preserve the primary error.
    }
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Run `work` in a transaction scoped to one tenant: RLS policies only expose rows whose
 * organization_id matches.
 */
export function withTenantTransaction<T>(
  organizationId: string,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const validOrgId = OrgIdSchema.parse(organizationId);
  return runInTransaction(async (client) => {
    await client.query("SELECT set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ organization_id: validOrgId }),
    ]);
  }, work);
}

/**
 * Run `work` in a transaction that may read `public.users` by email across tenants.
 * Only the `users_login_lookup` SELECT policy honours this flag; used solely by sign-in,
 * which must find an account before it knows the account's organization.
 */
export function withAuthLookupTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  return runInTransaction(async (client) => {
    await client.query("SELECT set_config('blackstart.auth_lookup', 'on', true)");
  }, work);
}

/**
 * Run `work` as `blackstart_app` with no tenant claim. RLS hides every tenant row; used only
 * to call SECURITY DEFINER helpers such as the shared rate limiter.
 */
export function withServiceTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  return runInTransaction(async () => undefined, work);
}

/**
 * Execute a parameterized query in a tenant-scoped RLS transaction and parse each row with Zod.
 */
export async function queryTenantRows<TOutput>(
  organizationId: string,
  sql: string,
  params: ReadonlyArray<string | number | boolean | null>,
  schema: z.ZodType<TOutput>,
): Promise<TOutput[]> {
  return withTenantTransaction(organizationId, async (client) => {
    const result = await client.query<QueryResultRow>(sql, [...params]);
    return result.rows.map((row) => schema.parse(row));
  });
}

/** Postgres unique-violation check (SQLSTATE 23505). */
export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "23505"
  );
}
