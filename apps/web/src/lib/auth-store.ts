import { randomUUID } from "node:crypto";
import { z } from "zod";
import { hashPassword, verifyPassword } from "@/lib/auth";
import {
  isDatabaseConfigured,
  isUniqueViolation,
  withAuthLookupTransaction,
  withTenantTransaction,
} from "@/lib/db";
import { DEFAULT_ORGANIZATION_ID } from "@/lib/ph-format";
import { AuthRoleSchema, type AuthRole } from "@/lib/session-token";

export interface StoredUserRecord {
  id: string;
  email: string;
  fullName: string;
  organizationId: string;
  organizationName: string;
  role: AuthRole;
  passwordHash: string;
  createdAt: string;
}

export type PublicUserRecord = Omit<StoredUserRecord, "passwordHash">;

export class DuplicateAccountError extends Error {
  constructor() {
    super("An account with this corporate email already exists.");
    this.name = "DuplicateAccountError";
  }
}

const DEMO_ACCOUNT = {
  id: "8b1e3c44-91a1-4f5b-b0f4-2135a4b10001",
  email: "ceo@meralco-blackstart.ph",
  fullName: "Elena Reyes-Santos",
  organizationName: "Manila Electric Company (Portfolio Sponsor)",
  role: "CEO Portfolio View" as const,
  password: "Blackstart!2026",
  createdAt: "2026-11-28T00:00:00.000Z",
};

// A well-formed hash that never matches, used to keep failed lookups constant-time.
const DUMMY_HASH = "scrypt$00000000000000000000000000000000$00";

function toPublicUser(user: StoredUserRecord): PublicUserRecord {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    organizationId: user.organizationId,
    organizationName: user.organizationName,
    role: user.role,
    createdAt: user.createdAt,
  };
}

/* ------------------------------------------------------------------------------------------
 * In-memory store: used only when DATABASE_URL is not configured (local development).
 * ---------------------------------------------------------------------------------------- */

const globalForAuthStore = globalThis as typeof globalThis & {
  __blackstartUserStore?: Map<string, StoredUserRecord>;
};

function getMemoryStore(): Map<string, StoredUserRecord> {
  if (globalForAuthStore.__blackstartUserStore === undefined) {
    const store = new Map<string, StoredUserRecord>();
    store.set(DEMO_ACCOUNT.email, {
      id: DEMO_ACCOUNT.id,
      email: DEMO_ACCOUNT.email,
      fullName: DEMO_ACCOUNT.fullName,
      organizationId: DEFAULT_ORGANIZATION_ID,
      organizationName: DEMO_ACCOUNT.organizationName,
      role: DEMO_ACCOUNT.role,
      passwordHash: hashPassword(DEMO_ACCOUNT.password),
      createdAt: DEMO_ACCOUNT.createdAt,
    });
    globalForAuthStore.__blackstartUserStore = store;
  }
  return globalForAuthStore.__blackstartUserStore;
}

/* ------------------------------------------------------------------------------------------
 * PostgreSQL store.
 * ---------------------------------------------------------------------------------------- */

const UserRowSchema = z.object({
  id: z.string(),
  email: z.string(),
  full_name: z.string(),
  organization_id: z.string(),
  organization_label: z.string().nullable(),
  role: AuthRoleSchema,
  password_hash: z.string(),
  created_at: z.coerce.date(),
});

const OrgNameRowSchema = z.object({ name: z.string() });

async function findDbUserByEmail(email: string): Promise<z.infer<typeof UserRowSchema> | null> {
  return withAuthLookupTransaction(async (client) => {
    const result = await client.query(
      `SELECT id, email, full_name, organization_id, organization_label, role, password_hash, created_at
         FROM public.users
        WHERE email = $1
        LIMIT 1`,
      [email],
    );
    const row = result.rows[0];
    return row === undefined ? null : UserRowSchema.parse(row);
  });
}

async function getOrganizationName(organizationId: string): Promise<string | null> {
  return withTenantTransaction(organizationId, async (client) => {
    const result = await client.query("SELECT name FROM public.organizations WHERE id = $1", [
      organizationId,
    ]);
    const row = result.rows[0];
    return row === undefined ? null : OrgNameRowSchema.parse(row).name;
  });
}

/* ------------------------------------------------------------------------------------------
 * Public API.
 * ---------------------------------------------------------------------------------------- */

export async function createUserAccount(input: {
  email: string;
  fullName: string;
  organizationName: string;
  role: AuthRole;
  password: string;
}): Promise<PublicUserRecord> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const record: StoredUserRecord = {
    id: randomUUID(),
    email: normalizedEmail,
    fullName: input.fullName.trim(),
    organizationId: DEFAULT_ORGANIZATION_ID,
    organizationName: input.organizationName.trim(),
    role: input.role,
    passwordHash: hashPassword(input.password),
    createdAt: new Date().toISOString(),
  };

  if (!isDatabaseConfigured()) {
    const store = getMemoryStore();
    if (store.has(normalizedEmail)) {
      throw new DuplicateAccountError();
    }
    store.set(normalizedEmail, record);
    return toPublicUser(record);
  }

  try {
    await withTenantTransaction(record.organizationId, async (client) => {
      await client.query(
        `INSERT INTO public.users
           (id, organization_id, email, full_name, organization_label, password_hash, role, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          record.id,
          record.organizationId,
          record.email,
          record.fullName,
          record.organizationName,
          record.passwordHash,
          record.role,
          record.createdAt,
        ],
      );
    });
  } catch (error: unknown) {
    if (isUniqueViolation(error)) {
      throw new DuplicateAccountError();
    }
    throw error;
  }
  return toPublicUser(record);
}

export async function authenticateUser(
  email: string,
  password: string,
): Promise<PublicUserRecord | null> {
  const normalizedEmail = email.trim().toLowerCase();

  if (!isDatabaseConfigured()) {
    const found = getMemoryStore().get(normalizedEmail);
    if (found === undefined) {
      verifyPassword(password, DUMMY_HASH);
      return null;
    }
    return verifyPassword(password, found.passwordHash) ? toPublicUser(found) : null;
  }

  const row = await findDbUserByEmail(normalizedEmail);
  if (row === null) {
    verifyPassword(password, DUMMY_HASH);
    return null;
  }
  if (!verifyPassword(password, row.password_hash)) {
    return null;
  }

  const organizationName =
    row.organization_label ?? (await getOrganizationName(row.organization_id)) ?? "Blackstart Organization";

  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    organizationId: row.organization_id,
    organizationName,
    role: row.role,
    createdAt: row.created_at.toISOString(),
  };
}

/** Look up an account id by email for audit logging of failed sign-ins (database mode only). */
export async function findAccountForAudit(
  email: string,
): Promise<{ id: string; organizationId: string } | null> {
  if (!isDatabaseConfigured()) {
    return null;
  }
  const row = await findDbUserByEmail(email.trim().toLowerCase());
  return row === null ? null : { id: row.id, organizationId: row.organization_id };
}
