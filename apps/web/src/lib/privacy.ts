import { createHash } from "node:crypto";

const DEFAULT_LOCAL_SALT = "blackstart-local-dev-salt-do-not-use-in-prod";

function resolveTenantSalt(overrideSalt?: string): string {
  if (overrideSalt !== undefined && overrideSalt.trim().length > 0) {
    return overrideSalt;
  }
  const envSalt = process.env.BLACKSTART_TENANT_SALT;
  if (envSalt !== undefined && envSalt.trim().length > 0) {
    return envSalt;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("BLACKSTART_TENANT_SALT must be configured in production.");
  }
  return DEFAULT_LOCAL_SALT;
}

/**
 * RA 10173 (Philippine Data Privacy Act) tenant-salted SHA-256 account pseudonymization.
 */
export function hashConsumerAccount(
  accountNumber: string,
  organizationId: string,
  tenantSalt?: string,
): string {
  const normalizedAcct = accountNumber.trim().toUpperCase();
  const normalizedOrg = organizationId.trim().toLowerCase();

  if (normalizedAcct.length === 0) {
    throw new Error("Consumer account number cannot be empty.");
  }
  if (normalizedOrg.length === 0) {
    throw new Error("organizationId is required for RA 10173 hashing.");
  }

  const salt = resolveTenantSalt(tenantSalt);
  return createHash("sha256")
    .update(`${salt}:${normalizedOrg}:${normalizedAcct}`, "utf8")
    .digest("hex");
}

export function computePayloadDigest(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}
