import { Pool, type QueryResultRow } from "pg";
import { z } from "zod";

let sharedPool: Pool | null = null;

function getPool(): Pool {
  if (sharedPool !== null) {
    return sharedPool;
  }

  const connectionString = process.env.DATABASE_URL;
  if (connectionString === undefined || connectionString.trim().length === 0) {
    throw new Error("DATABASE_URL environment variable is not configured.");
  }

  sharedPool = new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });

  return sharedPool;
}

const OrganizationIdSchema = z.uuid();

/**
 * Execute a parameterized PostgreSQL query inside a transaction scoped to the
 * authenticated tenant's JWT `organization_id` claim so Row-Level Security (RLS)
 * policies enforce multi-tenant isolation at the database layer.
 * Every returned row is validated at runtime with the provided Zod 4 schema.
 */
export async function queryTenantRows<TOutput>(
  organizationId: string,
  sql: string,
  params: ReadonlyArray<string | number | boolean | null>,
  schema: z.ZodType<TOutput>,
): Promise<TOutput[]> {
  const validOrgId = OrganizationIdSchema.parse(organizationId);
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
      // Preserve the original query error if rollback also fails
    }
    throw error;
  } finally {
    client.release();
  }
}
