import { randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { founderRoleFor, type OrganizationType } from "@/lib/access";
import { findMemoryUserByEmail, getMemoryAccounts, type MemoryUser } from "@/lib/account-memory";
import { hashPassword, verifyPassword } from "@/lib/auth";
import {
  isDatabaseConfigured,
  isUniqueViolation,
  withAuthLookupTransaction,
  withTenantTransaction,
} from "@/lib/db";
import { AuthRoleSchema, type AuthRole } from "@/lib/session-token";

/** An account as the app shows it: never carries the password hash. */
export interface AccountRecord {
  id: string;
  email: string;
  fullName: string;
  organizationId: string;
  organizationName: string;
  role: AuthRole;
  isOrgAdmin: boolean;
  emailVerified: boolean;
  active: boolean;
  createdAt: string;
}

export class DuplicateAccountError extends Error {
  constructor() {
    super("An account with this email already exists.");
    this.name = "DuplicateAccountError";
  }
}

export class MemberUpdateError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409,
  ) {
    super(message);
    this.name = "MemberUpdateError";
  }
}

// A well-formed hash that never matches, used to keep failed lookups constant-time.
const DUMMY_HASH = "scrypt$00000000000000000000000000000000$00";

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function memoryToAccount(user: MemoryUser): AccountRecord {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    organizationId: user.organizationId,
    organizationName: user.organizationName,
    role: user.role,
    isOrgAdmin: user.isOrgAdmin,
    emailVerified: user.emailVerifiedAt !== null,
    active: user.deactivatedAt === null,
    createdAt: user.createdAt,
  };
}

/* ------------------------------------------------------------------------------------------
 * PostgreSQL rows.
 * ---------------------------------------------------------------------------------------- */

const USER_COLUMNS = `u.id, u.email, u.full_name, u.organization_id, u.organization_label, u.role,
  u.password_hash, u.created_at, u.is_org_admin, u.email_verified_at, u.deactivated_at,
  u.password_changed_at`;

const UserRowSchema = z.object({
  id: z.string(),
  email: z.string(),
  full_name: z.string(),
  organization_id: z.string(),
  organization_label: z.string().nullable(),
  role: AuthRoleSchema,
  password_hash: z.string(),
  created_at: z.coerce.date(),
  is_org_admin: z.boolean(),
  email_verified_at: z.coerce.date().nullable(),
  deactivated_at: z.coerce.date().nullable(),
  password_changed_at: z.coerce.date().nullable(),
});

type UserRow = z.infer<typeof UserRowSchema>;

const OrgNameRowSchema = z.object({ name: z.string() });

function rowToAccount(row: UserRow, organizationName: string): AccountRecord {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    organizationId: row.organization_id,
    organizationName,
    role: row.role,
    isOrgAdmin: row.is_org_admin,
    emailVerified: row.email_verified_at !== null,
    active: row.deactivated_at === null,
    createdAt: row.created_at.toISOString(),
  };
}

async function findDbUserByEmail(email: string): Promise<UserRow | null> {
  return withAuthLookupTransaction(async (client) => {
    const result = await client.query(
      `SELECT ${USER_COLUMNS} FROM public.users u WHERE u.email = $1 LIMIT 1`,
      [email],
    );
    const row = result.rows[0];
    return row === undefined ? null : UserRowSchema.parse(row);
  });
}

export async function readOrganizationName(client: PoolClient, organizationId: string): Promise<string | null> {
  const result = await client.query("SELECT name FROM public.organizations WHERE id = $1", [organizationId]);
  const row = result.rows[0];
  return row === undefined ? null : OrgNameRowSchema.parse(row).name;
}

async function organizationNameFor(row: UserRow): Promise<string> {
  if (row.organization_label !== null && row.organization_label.length > 0) {
    return row.organization_label;
  }
  const name = await withTenantTransaction(row.organization_id, (client) =>
    readOrganizationName(client, row.organization_id),
  );
  return name ?? "Blackstart Organization";
}

/** Insert an account row inside an already tenant-scoped transaction. */
export async function insertUserRow(
  client: PoolClient,
  input: {
    id: string;
    organizationId: string;
    email: string;
    fullName: string;
    organizationLabel: string;
    passwordHash: string;
    role: AuthRole;
    isOrgAdmin: boolean;
    emailVerified: boolean;
    createdAt: string;
  },
): Promise<void> {
  await client.query(
    `INSERT INTO public.users
       (id, organization_id, email, full_name, organization_label, password_hash, role,
        is_org_admin, email_verified_at, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CASE WHEN $9::boolean THEN now() ELSE NULL END, $10)`,
    [
      input.id,
      input.organizationId,
      input.email,
      input.fullName,
      input.organizationLabel,
      input.passwordHash,
      input.role,
      input.isOrgAdmin,
      input.emailVerified,
      input.createdAt,
    ],
  );
}

/* ------------------------------------------------------------------------------------------
 * Sign-up: a new organization and its first admin.
 * ---------------------------------------------------------------------------------------- */

function organizationCode(): string {
  return `ORG-${randomBytes(5).toString("hex").toUpperCase()}`;
}

export async function createOrganizationWithFounder(input: {
  fullName: string;
  email: string;
  organizationName: string;
  organizationType: OrganizationType;
  password: string;
}): Promise<AccountRecord> {
  const email = normalizeEmail(input.email);
  const organizationId = randomUUID();
  const organizationName = input.organizationName.trim();
  const user: MemoryUser = {
    id: randomUUID(),
    email,
    fullName: input.fullName.trim(),
    organizationId,
    organizationName,
    role: founderRoleFor(input.organizationType),
    isOrgAdmin: true,
    passwordHash: hashPassword(input.password),
    createdAt: new Date().toISOString(),
    emailVerifiedAt: null,
    deactivatedAt: null,
    passwordChangedAt: null,
  };

  if (!isDatabaseConfigured()) {
    const state = getMemoryAccounts();
    if (findMemoryUserByEmail(email) !== undefined) {
      throw new DuplicateAccountError();
    }
    state.organizations.set(organizationId, {
      id: organizationId,
      name: organizationName,
      roleTier: input.organizationType,
    });
    state.users.set(user.id, user);
    return memoryToAccount(user);
  }

  try {
    await withTenantTransaction(organizationId, async (client) => {
      await client.query(
        `INSERT INTO public.organizations (id, code, name, role_tier) VALUES ($1, $2, $3, $4)`,
        [organizationId, organizationCode(), organizationName, input.organizationType],
      );
      await insertUserRow(client, {
        id: user.id,
        organizationId,
        email,
        fullName: user.fullName,
        organizationLabel: organizationName,
        passwordHash: user.passwordHash,
        role: user.role,
        isOrgAdmin: true,
        emailVerified: false,
        createdAt: user.createdAt,
      });
    });
  } catch (error: unknown) {
    if (isUniqueViolation(error)) {
      throw new DuplicateAccountError();
    }
    throw error;
  }
  return memoryToAccount(user);
}

/* ------------------------------------------------------------------------------------------
 * Sign-in.
 * ---------------------------------------------------------------------------------------- */

export type AuthenticationResult =
  | { status: "ok"; account: AccountRecord }
  | { status: "invalid" }
  | { status: "deactivated" };

export async function authenticateUser(email: string, password: string): Promise<AuthenticationResult> {
  const normalizedEmail = normalizeEmail(email);

  if (!isDatabaseConfigured()) {
    const found = findMemoryUserByEmail(normalizedEmail);
    if (found === undefined) {
      verifyPassword(password, DUMMY_HASH);
      return { status: "invalid" };
    }
    if (!verifyPassword(password, found.passwordHash)) {
      return { status: "invalid" };
    }
    return found.deactivatedAt === null ? { status: "ok", account: memoryToAccount(found) } : { status: "deactivated" };
  }

  const row = await findDbUserByEmail(normalizedEmail);
  if (row === null) {
    verifyPassword(password, DUMMY_HASH);
    return { status: "invalid" };
  }
  if (!verifyPassword(password, row.password_hash)) {
    return { status: "invalid" };
  }
  if (row.deactivated_at !== null) {
    return { status: "deactivated" };
  }
  return { status: "ok", account: rowToAccount(row, await organizationNameFor(row)) };
}

/** Look up an account by email (any tenant) for audit logging and self-service links. */
export async function findAccountByEmail(email: string): Promise<AccountRecord | null> {
  const normalizedEmail = normalizeEmail(email);
  if (!isDatabaseConfigured()) {
    const found = findMemoryUserByEmail(normalizedEmail);
    return found === undefined ? null : memoryToAccount(found);
  }
  const row = await findDbUserByEmail(normalizedEmail);
  return row === null ? null : rowToAccount(row, row.organization_label ?? "Blackstart Organization");
}

/** Look up an account id by email for audit logging of failed sign-ins (database mode only). */
export async function findAccountForAudit(
  email: string,
): Promise<{ id: string; organizationId: string } | null> {
  if (!isDatabaseConfigured()) {
    return null;
  }
  const row = await findDbUserByEmail(normalizeEmail(email));
  return row === null ? null : { id: row.id, organizationId: row.organization_id };
}

/* ------------------------------------------------------------------------------------------
 * Session freshness: the live state of the account behind a session.
 * ---------------------------------------------------------------------------------------- */

export interface SessionAccountState {
  account: AccountRecord;
  /** Sessions issued before this moment (epoch ms) are no longer valid. */
  passwordChangedAtMs: number | null;
}

export async function loadSessionAccount(
  userId: string,
  organizationId: string,
): Promise<SessionAccountState | null> {
  if (!isDatabaseConfigured()) {
    const found = getMemoryAccounts().users.get(userId);
    if (found === undefined || found.organizationId !== organizationId) {
      return null;
    }
    return {
      account: memoryToAccount(found),
      passwordChangedAtMs: found.passwordChangedAt === null ? null : Date.parse(found.passwordChangedAt),
    };
  }

  return withTenantTransaction(organizationId, async (client) => {
    const result = await client.query(`SELECT ${USER_COLUMNS} FROM public.users u WHERE u.id = $1`, [userId]);
    const raw = result.rows[0];
    if (raw === undefined) {
      return null;
    }
    const row = UserRowSchema.parse(raw);
    const organizationName =
      row.organization_label ?? (await readOrganizationName(client, organizationId)) ?? "Blackstart Organization";
    return {
      account: rowToAccount(row, organizationName),
      passwordChangedAtMs: row.password_changed_at === null ? null : row.password_changed_at.getTime(),
    };
  });
}

/* ------------------------------------------------------------------------------------------
 * Members screen.
 * ---------------------------------------------------------------------------------------- */

export async function listMembers(organizationId: string): Promise<AccountRecord[]> {
  if (!isDatabaseConfigured()) {
    return [...getMemoryAccounts().users.values()]
      .filter((user) => user.organizationId === organizationId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map(memoryToAccount);
  }
  return withTenantTransaction(organizationId, async (client) => {
    const result = await client.query(
      `SELECT ${USER_COLUMNS} FROM public.users u ORDER BY u.created_at ASC LIMIT 500`,
    );
    const organizationName = (await readOrganizationName(client, organizationId)) ?? "Blackstart Organization";
    return result.rows.map((raw) => {
      const row = UserRowSchema.parse(raw);
      return rowToAccount(row, row.organization_label ?? organizationName);
    });
  });
}

export interface MemberChanges {
  role?: AuthRole;
  isOrgAdmin?: boolean;
  active?: boolean;
}

/** Change another member's role, admin rights or access. Admins cannot change themselves. */
export async function updateMember(
  organizationId: string,
  actorUserId: string,
  memberId: string,
  changes: MemberChanges,
): Promise<AccountRecord> {
  if (memberId === actorUserId) {
    throw new MemberUpdateError("You can't change your own role or access. Ask another admin.", 400);
  }
  if (changes.role === undefined && changes.isOrgAdmin === undefined && changes.active === undefined) {
    throw new MemberUpdateError("Nothing to change.", 400);
  }

  if (!isDatabaseConfigured()) {
    const user = getMemoryAccounts().users.get(memberId);
    if (user === undefined || user.organizationId !== organizationId) {
      throw new MemberUpdateError("Member not found.", 404);
    }
    if (changes.role !== undefined) user.role = changes.role;
    if (changes.isOrgAdmin !== undefined) user.isOrgAdmin = changes.isOrgAdmin;
    if (changes.active !== undefined) {
      user.deactivatedAt = changes.active ? null : new Date().toISOString();
    }
    return memoryToAccount(user);
  }

  return withTenantTransaction(organizationId, async (client) => {
    const result = await client.query(
      `UPDATE public.users u
          SET role = COALESCE($2, u.role),
              is_org_admin = COALESCE($3, u.is_org_admin),
              deactivated_at = CASE
                WHEN $4::boolean IS NULL THEN u.deactivated_at
                WHEN $4::boolean THEN NULL
                ELSE COALESCE(u.deactivated_at, now())
              END
        WHERE u.id = $1
        RETURNING ${USER_COLUMNS}`,
      [memberId, changes.role ?? null, changes.isOrgAdmin ?? null, changes.active ?? null],
    );
    const raw = result.rows[0];
    if (raw === undefined) {
      throw new MemberUpdateError("Member not found.", 404);
    }
    const row = UserRowSchema.parse(raw);
    const organizationName =
      row.organization_label ?? (await readOrganizationName(client, organizationId)) ?? "Blackstart Organization";
    return rowToAccount(row, organizationName);
  });
}
