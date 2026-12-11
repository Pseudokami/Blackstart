import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  findMemoryUserByEmail,
  getMemoryAccounts,
  type AuthTokenPurpose,
  type MemoryUser,
} from "@/lib/account-memory";
import { hashPassword } from "@/lib/auth";
import {
  DuplicateAccountError,
  insertUserRow,
  normalizeEmail,
  readOrganizationName,
  type AccountRecord,
} from "@/lib/auth-store";
import {
  isDatabaseConfigured,
  isUniqueViolation,
  withAuthLookupTransaction,
  withTenantTransaction,
} from "@/lib/db";
import { generateLinkToken, hashLinkToken } from "@/lib/mailer";
import { AuthRoleSchema, type AuthRole } from "@/lib/session-token";

/**
 * Invitations (join an organization with an admin-chosen role) and single-use tokens for
 * password reset and email verification. Only SHA-256 hashes of tokens are stored.
 */

export const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const TOKEN_TTL_MS: Record<AuthTokenPurpose, number> = {
  password_reset: 60 * 60 * 1000,
  email_verification: 24 * 60 * 60 * 1000,
};

export type InvitationStatus = "pending" | "accepted" | "revoked" | "expired";

export interface InvitationRecord {
  id: string;
  email: string;
  role: AuthRole;
  createdAt: string;
  expiresAt: string;
  status: InvitationStatus;
}

export class InvitationError extends Error {
  constructor(
    message: string,
    readonly status: 404 | 409 | 410,
  ) {
    super(message);
    this.name = "InvitationError";
  }
}

function invitationStatus(row: {
  acceptedAt: string | null;
  revokedAt: string | null;
  expiresAt: string;
}): InvitationStatus {
  if (row.acceptedAt !== null) return "accepted";
  if (row.revokedAt !== null) return "revoked";
  if (Date.parse(row.expiresAt) <= Date.now()) return "expired";
  return "pending";
}

const InvitationRowSchema = z.object({
  id: z.string(),
  organization_id: z.string(),
  email: z.string(),
  role: AuthRoleSchema,
  created_at: z.coerce.date(),
  expires_at: z.coerce.date(),
  accepted_at: z.coerce.date().nullable(),
  revoked_at: z.coerce.date().nullable(),
});

function invitationRowToRecord(row: z.infer<typeof InvitationRowSchema>): InvitationRecord {
  const expiresAt = row.expires_at.toISOString();
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    createdAt: row.created_at.toISOString(),
    expiresAt,
    status: invitationStatus({
      acceptedAt: row.accepted_at === null ? null : row.accepted_at.toISOString(),
      revokedAt: row.revoked_at === null ? null : row.revoked_at.toISOString(),
      expiresAt,
    }),
  };
}

const INVITATION_COLUMNS =
  "id, organization_id, email, role, created_at, expires_at, accepted_at, revoked_at";

/* ------------------------------------------------------------------------------------------
 * Invitations.
 * ---------------------------------------------------------------------------------------- */

export async function createInvitation(input: {
  organizationId: string;
  email: string;
  role: AuthRole;
  invitedBy: string;
}): Promise<{ invitation: InvitationRecord; token: string }> {
  const email = normalizeEmail(input.email);
  const { token, tokenHash } = generateLinkToken();
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + INVITATION_TTL_MS);

  if (!isDatabaseConfigured()) {
    if (findMemoryUserByEmail(email) !== undefined) {
      throw new DuplicateAccountError();
    }
    const id = randomUUID();
    const record = {
      id,
      organizationId: input.organizationId,
      email,
      role: input.role,
      tokenHash,
      invitedBy: input.invitedBy,
      createdAt: createdAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      acceptedAt: null,
      acceptedUserId: null,
      revokedAt: null,
    };
    getMemoryAccounts().invitations.set(id, record);
    return {
      token,
      invitation: { id, email, role: input.role, createdAt: record.createdAt, expiresAt: record.expiresAt, status: "pending" },
    };
  }

  const existing = await withAuthLookupTransaction(async (client) => {
    const result = await client.query("SELECT 1 FROM public.users WHERE email = $1", [email]);
    return result.rowCount !== null && result.rowCount > 0;
  });
  if (existing) {
    throw new DuplicateAccountError();
  }

  return withTenantTransaction(input.organizationId, async (client) => {
    const result = await client.query(
      `INSERT INTO public.organization_invitations
         (organization_id, email, role, token_hash, invited_by, created_at, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING ${INVITATION_COLUMNS}`,
      [input.organizationId, email, input.role, tokenHash, input.invitedBy, createdAt.toISOString(), expiresAt.toISOString()],
    );
    return { token, invitation: invitationRowToRecord(InvitationRowSchema.parse(result.rows[0])) };
  });
}

export async function listInvitations(organizationId: string): Promise<InvitationRecord[]> {
  if (!isDatabaseConfigured()) {
    return [...getMemoryAccounts().invitations.values()]
      .filter((row) => row.organizationId === organizationId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((row) => ({
        id: row.id,
        email: row.email,
        role: row.role,
        createdAt: row.createdAt,
        expiresAt: row.expiresAt,
        status: invitationStatus(row),
      }));
  }
  return withTenantTransaction(organizationId, async (client) => {
    const result = await client.query(
      `SELECT ${INVITATION_COLUMNS} FROM public.organization_invitations ORDER BY created_at DESC LIMIT 200`,
    );
    return result.rows.map((raw) => invitationRowToRecord(InvitationRowSchema.parse(raw)));
  });
}

/** Revoke a pending invitation. Returns false when it was not pending. */
export async function revokeInvitation(organizationId: string, invitationId: string): Promise<boolean> {
  if (!isDatabaseConfigured()) {
    const row = getMemoryAccounts().invitations.get(invitationId);
    if (row === undefined || row.organizationId !== organizationId || invitationStatus(row) !== "pending") {
      return false;
    }
    row.revokedAt = new Date().toISOString();
    return true;
  }
  return withTenantTransaction(organizationId, async (client) => {
    const result = await client.query(
      `UPDATE public.organization_invitations
          SET revoked_at = now()
        WHERE id = $1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()`,
      [invitationId],
    );
    return result.rowCount === 1;
  });
}

export interface InvitationPreview {
  email: string;
  role: AuthRole;
  organizationName: string;
  expiresAt: string;
}

/** What an invitation link offers, if it is still usable. */
export async function previewInvitation(token: string): Promise<InvitationPreview | null> {
  const tokenHash = hashLinkToken(token);

  if (!isDatabaseConfigured()) {
    const state = getMemoryAccounts();
    const row = [...state.invitations.values()].find((entry) => entry.tokenHash === tokenHash);
    if (row === undefined || invitationStatus(row) !== "pending") {
      return null;
    }
    const organization = state.organizations.get(row.organizationId);
    return {
      email: row.email,
      role: row.role,
      organizationName: organization?.name ?? "Blackstart Organization",
      expiresAt: row.expiresAt,
    };
  }

  const row = await withAuthLookupTransaction(async (client) => {
    const result = await client.query(
      `SELECT ${INVITATION_COLUMNS} FROM public.organization_invitations WHERE token_hash = $1`,
      [tokenHash],
    );
    const raw = result.rows[0];
    return raw === undefined ? null : InvitationRowSchema.parse(raw);
  });
  if (row === null || invitationRowToRecord(row).status !== "pending") {
    return null;
  }
  const organizationName = await withTenantTransaction(row.organization_id, (client) =>
    readOrganizationName(client, row.organization_id),
  );
  return {
    email: row.email,
    role: row.role,
    organizationName: organizationName ?? "Blackstart Organization",
    expiresAt: row.expires_at.toISOString(),
  };
}

/** Create the invited person's account. The invitation is used up in the same transaction. */
export async function acceptInvitation(input: {
  token: string;
  fullName: string;
  password: string;
}): Promise<AccountRecord> {
  const tokenHash = hashLinkToken(input.token);
  const passwordHash = hashPassword(input.password);
  const createdAt = new Date().toISOString();
  const userId = randomUUID();
  const gone = new InvitationError("This invitation has expired, was revoked, or was already used.", 410);

  if (!isDatabaseConfigured()) {
    const state = getMemoryAccounts();
    const row = [...state.invitations.values()].find((entry) => entry.tokenHash === tokenHash);
    if (row === undefined) {
      throw new InvitationError("This invitation link is not valid.", 404);
    }
    if (invitationStatus(row) !== "pending") {
      throw gone;
    }
    if (findMemoryUserByEmail(row.email) !== undefined) {
      throw new DuplicateAccountError();
    }
    const organizationName = state.organizations.get(row.organizationId)?.name ?? "Blackstart Organization";
    const user: MemoryUser = {
      id: userId,
      email: row.email,
      fullName: input.fullName.trim(),
      organizationId: row.organizationId,
      organizationName,
      role: row.role,
      isOrgAdmin: false,
      passwordHash,
      createdAt,
      // The link reached them through the address it was sent to (or from their admin).
      emailVerifiedAt: createdAt,
      deactivatedAt: null,
      passwordChangedAt: null,
    };
    state.users.set(user.id, user);
    row.acceptedAt = createdAt;
    row.acceptedUserId = user.id;
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      organizationId: user.organizationId,
      organizationName,
      role: user.role,
      isOrgAdmin: false,
      emailVerified: true,
      active: true,
      createdAt,
    };
  }

  const row = await withAuthLookupTransaction(async (client) => {
    const result = await client.query(
      `SELECT ${INVITATION_COLUMNS} FROM public.organization_invitations WHERE token_hash = $1`,
      [tokenHash],
    );
    const raw = result.rows[0];
    return raw === undefined ? null : InvitationRowSchema.parse(raw);
  });
  if (row === null) {
    throw new InvitationError("This invitation link is not valid.", 404);
  }

  try {
    return await withTenantTransaction(row.organization_id, async (client) => {
      const organizationName =
        (await readOrganizationName(client, row.organization_id)) ?? "Blackstart Organization";
      await insertUserRow(client, {
        id: userId,
        organizationId: row.organization_id,
        email: row.email,
        fullName: input.fullName.trim(),
        organizationLabel: organizationName,
        passwordHash,
        role: row.role,
        isOrgAdmin: false,
        emailVerified: true,
        createdAt,
      });
      const used = await client.query(
        `UPDATE public.organization_invitations
            SET accepted_at = now(), accepted_user_id = $2
          WHERE id = $1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()`,
        [row.id, userId],
      );
      if (used.rowCount !== 1) {
        throw gone;
      }
      return {
        id: userId,
        email: row.email,
        fullName: input.fullName.trim(),
        organizationId: row.organization_id,
        organizationName,
        role: row.role,
        isOrgAdmin: false,
        emailVerified: true,
        active: true,
        createdAt,
      };
    });
  } catch (error: unknown) {
    if (isUniqueViolation(error)) {
      throw new DuplicateAccountError();
    }
    throw error;
  }
}

/* ------------------------------------------------------------------------------------------
 * Password reset and email verification tokens.
 * ---------------------------------------------------------------------------------------- */

export async function issueAuthToken(input: {
  organizationId: string;
  userId: string;
  purpose: AuthTokenPurpose;
  createdBy: string | null;
}): Promise<{ token: string; expiresAt: string }> {
  const { token, tokenHash } = generateLinkToken();
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + TOKEN_TTL_MS[input.purpose]).toISOString();

  if (!isDatabaseConfigured()) {
    getMemoryAccounts().tokens.set(tokenHash, {
      id: randomUUID(),
      organizationId: input.organizationId,
      userId: input.userId,
      purpose: input.purpose,
      tokenHash,
      createdBy: input.createdBy,
      createdAt: createdAt.toISOString(),
      expiresAt,
      usedAt: null,
    });
    return { token, expiresAt };
  }

  await withTenantTransaction(input.organizationId, async (client) => {
    await client.query(
      `INSERT INTO public.auth_tokens (organization_id, user_id, purpose, token_hash, created_by, created_at, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [input.organizationId, input.userId, input.purpose, tokenHash, input.createdBy, createdAt.toISOString(), expiresAt],
    );
  });
  return { token, expiresAt };
}

const TokenRowSchema = z.object({
  id: z.string(),
  organization_id: z.string(),
  user_id: z.string(),
  purpose: z.enum(["password_reset", "email_verification"]),
});

export type TokenUseResult =
  | { ok: true; organizationId: string; userId: string }
  | { ok: false; reason: "invalid" | "expired" };

/**
 * Use a token once. For a password reset, sets the new password and ends every existing
 * session; for email verification, marks the address verified. Other unused tokens of the
 * same purpose for that account are retired too.
 */
export async function redeemAuthToken(
  token: string,
  purpose: AuthTokenPurpose,
  newPassword?: string,
): Promise<TokenUseResult> {
  const tokenHash = hashLinkToken(token);
  if (purpose === "password_reset" && (newPassword === undefined || newPassword.length === 0)) {
    throw new Error("A new password is required.");
  }
  const passwordHash = newPassword === undefined ? null : hashPassword(newPassword);

  if (!isDatabaseConfigured()) {
    const state = getMemoryAccounts();
    const row = state.tokens.get(tokenHash);
    if (row === undefined || row.purpose !== purpose) {
      return { ok: false, reason: "invalid" };
    }
    if (row.usedAt !== null || Date.parse(row.expiresAt) <= Date.now()) {
      return { ok: false, reason: "expired" };
    }
    const user = state.users.get(row.userId);
    if (user === undefined) {
      return { ok: false, reason: "invalid" };
    }
    const now = new Date().toISOString();
    for (const other of state.tokens.values()) {
      if (other.userId === row.userId && other.purpose === purpose && other.usedAt === null) {
        other.usedAt = now;
      }
    }
    if (purpose === "password_reset" && passwordHash !== null) {
      user.passwordHash = passwordHash;
      user.passwordChangedAt = now;
    } else {
      user.emailVerifiedAt = user.emailVerifiedAt ?? now;
    }
    return { ok: true, organizationId: row.organizationId, userId: row.userId };
  }

  const found = await withAuthLookupTransaction(async (client) => {
    const result = await client.query(
      `SELECT id, organization_id, user_id, purpose FROM public.auth_tokens WHERE token_hash = $1`,
      [tokenHash],
    );
    const raw = result.rows[0];
    return raw === undefined ? null : TokenRowSchema.parse(raw);
  });
  if (found === null || found.purpose !== purpose) {
    return { ok: false, reason: "invalid" };
  }

  return withTenantTransaction(found.organization_id, async (client) => {
    const used = await client.query(
      `UPDATE public.auth_tokens SET used_at = now()
        WHERE id = $1 AND used_at IS NULL AND expires_at > now()`,
      [found.id],
    );
    if (used.rowCount !== 1) {
      return { ok: false, reason: "expired" } as const;
    }
    await client.query(
      `UPDATE public.auth_tokens SET used_at = now()
        WHERE user_id = $1 AND purpose = $2 AND used_at IS NULL`,
      [found.user_id, purpose],
    );
    if (purpose === "password_reset") {
      await client.query(
        `UPDATE public.users SET password_hash = $2, password_changed_at = now() WHERE id = $1`,
        [found.user_id, passwordHash],
      );
    } else {
      await client.query(
        `UPDATE public.users SET email_verified_at = COALESCE(email_verified_at, now()) WHERE id = $1`,
        [found.user_id],
      );
    }
    return { ok: true, organizationId: found.organization_id, userId: found.user_id } as const;
  });
}
