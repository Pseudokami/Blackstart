import { Pool, type QueryResultRow } from "pg";
import { z } from "zod";
import { getServerEnv } from "@/lib/env";

let sharedPool: Pool | null = null;

function getPool(): Pool {
  if (sharedPool !== null) {
    return sharedPool;
  }
  const env = getServerEnv();
  if (env.DATABASE_URL === undefined || env.DATABASE_URL.trim().length === 0) {
    throw new Error("DATABASE_URL is not configured.");
  }
  sharedPool = new Pool({
    connectionString: env.DATABASE_URL,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
  return sharedPool;
}

const OrgIdSchema = z.uuid();

/**
 * Execute a strictly parameterized SQL query inside a PostgreSQL RLS transaction
 * scoped to the tenant's JWT organization_id claim and parsed at runtime via Zod 4.6.7.
 */
export async function queryTenantRows<TOutput>(
  organizationId: string,
  sql: string,
  params: ReadonlyArray<string | number | boolean | null>,
  schema: z.ZodType<TOutput>,
): Promise<TOutput[]> {
  const validOrgId = OrgIdSchema.parse(organizationId);
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ organization_id: validOrgId }),
    ]);
    const result = await client.query<QueryResultRow>(sql, [...params]);
    await client.query("COMMIT");
    return result.rows.map((row) => schema.parse(row));
  } catch (error: unknown) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Preserve primary error
    }
    throw error;
  } finally {
    client.release();
  }
}
