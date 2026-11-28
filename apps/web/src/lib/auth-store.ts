import { randomUUID } from "node:crypto";
import { hashPassword, verifyPassword } from "@/lib/auth";
import { DEFAULT_ORGANIZATION_ID } from "@/lib/ph-format";
import type { AuthRole } from "@/lib/session-token";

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

const globalForAuthStore = globalThis as typeof globalThis & {
  __blackstartUserStore?: Map<string, StoredUserRecord>;
};

function getUserStore(): Map<string, StoredUserRecord> {
  if (globalForAuthStore.__blackstartUserStore === undefined) {
    const store = new Map<string, StoredUserRecord>();
    // Pre-seeded executive demo account with scrypt salted hash
    const demoEmail = "ceo@meralco-blackstart.ph";
    store.set(demoEmail, {
      id: "8b1e3c44-91a1-4f5b-b0f4-2135a4b10001",
      email: demoEmail,
      fullName: "Elena Reyes-Santos",
      organizationId: DEFAULT_ORGANIZATION_ID,
      organizationName: "Manila Electric Company (Portfolio Sponsor)",
      role: "CEO Portfolio View",
      passwordHash: hashPassword("Blackstart!2026"),
      createdAt: "2026-11-28T00:00:00.000Z",
    });
    globalForAuthStore.__blackstartUserStore = store;
  }
  return globalForAuthStore.__blackstartUserStore;
}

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

export function createUserAccount(input: {
  email: string;
  fullName: string;
  organizationName: string;
  role: AuthRole;
  password: string;
}): PublicUserRecord {
  const store = getUserStore();
  const normalizedEmail = input.email.trim().toLowerCase();

  if (store.has(normalizedEmail)) {
    throw new Error("An account with this corporate email already exists.");
  }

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

  store.set(normalizedEmail, record);
  return toPublicUser(record);
}

export function authenticateUser(email: string, password: string): PublicUserRecord | null {
  const store = getUserStore();
  const normalizedEmail = email.trim().toLowerCase();
  const found = store.get(normalizedEmail);
  if (found === undefined) {
    // Perform dummy scrypt check to mitigate timing enumeration
    verifyPassword(password, "scrypt$00000000000000000000000000000000$00");
    return null;
  }

  if (!verifyPassword(password, found.passwordHash)) {
    return null;
  }

  return toPublicUser(found);
}
