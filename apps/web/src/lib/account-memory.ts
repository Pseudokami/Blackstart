import { hashPassword } from "@/lib/auth";
import { DEFAULT_ORGANIZATION_ID } from "@/lib/ph-format";
import type { AuthRole } from "@/lib/session-token";

/**
 * In-memory account data, used only when DATABASE_URL is not configured (local development
 * and unit tests). Mirrors the Postgres tables closely enough to exercise the same flows.
 */

export interface MemoryOrganization {
  id: string;
  name: string;
  roleTier: string;
}

export interface MemoryUser {
  id: string;
  email: string;
  fullName: string;
  organizationId: string;
  organizationName: string;
  role: AuthRole;
  isOrgAdmin: boolean;
  passwordHash: string;
  createdAt: string;
  emailVerifiedAt: string | null;
  deactivatedAt: string | null;
  passwordChangedAt: string | null;
}

export interface MemoryInvitation {
  id: string;
  organizationId: string;
  email: string;
  role: AuthRole;
  tokenHash: string;
  invitedBy: string | null;
  createdAt: string;
  expiresAt: string;
  acceptedAt: string | null;
  acceptedUserId: string | null;
  revokedAt: string | null;
}

export type AuthTokenPurpose = "password_reset" | "email_verification";

export interface MemoryAuthToken {
  id: string;
  organizationId: string;
  userId: string;
  purpose: AuthTokenPurpose;
  tokenHash: string;
  createdBy: string | null;
  createdAt: string;
  expiresAt: string;
  usedAt: string | null;
}

export interface MemoryAccountState {
  organizations: Map<string, MemoryOrganization>;
  users: Map<string, MemoryUser>;
  invitations: Map<string, MemoryInvitation>;
  tokens: Map<string, MemoryAuthToken>;
}

export const DEMO_ACCOUNT = {
  id: "8b1e3c44-91a1-4f5b-b0f4-2135a4b10001",
  email: "ceo@meralco-blackstart.ph",
  fullName: "Elena Reyes-Santos",
  organizationName: "Manila Electric Company (Portfolio Sponsor)",
  role: "CEO Portfolio View" as const,
  password: "Blackstart!2026",
  createdAt: "2026-11-28T00:00:00.000Z",
};

const globalForAccounts = globalThis as typeof globalThis & {
  __blackstartAccountState?: MemoryAccountState;
};

function seedState(): MemoryAccountState {
  const state: MemoryAccountState = {
    organizations: new Map(),
    users: new Map(),
    invitations: new Map(),
    tokens: new Map(),
  };
  state.organizations.set(DEFAULT_ORGANIZATION_ID, {
    id: DEFAULT_ORGANIZATION_ID,
    name: DEMO_ACCOUNT.organizationName,
    roleTier: "du_sponsor",
  });
  state.users.set(DEMO_ACCOUNT.id, {
    id: DEMO_ACCOUNT.id,
    email: DEMO_ACCOUNT.email,
    fullName: DEMO_ACCOUNT.fullName,
    organizationId: DEFAULT_ORGANIZATION_ID,
    organizationName: DEMO_ACCOUNT.organizationName,
    role: DEMO_ACCOUNT.role,
    isOrgAdmin: true,
    passwordHash: hashPassword(DEMO_ACCOUNT.password),
    createdAt: DEMO_ACCOUNT.createdAt,
    emailVerifiedAt: DEMO_ACCOUNT.createdAt,
    deactivatedAt: null,
    passwordChangedAt: null,
  });
  return state;
}

export function getMemoryAccounts(): MemoryAccountState {
  if (globalForAccounts.__blackstartAccountState === undefined) {
    globalForAccounts.__blackstartAccountState = seedState();
  }
  return globalForAccounts.__blackstartAccountState;
}

export function findMemoryUserByEmail(email: string): MemoryUser | undefined {
  for (const user of getMemoryAccounts().users.values()) {
    if (user.email === email) {
      return user;
    }
  }
  return undefined;
}

/** Test helper: start again from the seeded demo organization. */
export function resetMemoryAccounts(): void {
  globalForAccounts.__blackstartAccountState = seedState();
}
