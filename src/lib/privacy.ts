import { createHash } from "node:crypto";

const DEFAULT_DEV_TENANT_SALT = "blackstart-local-dev-salt-do-not-use-in-prod";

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
  return DEFAULT_DEV_TENANT_SALT;
}

/**
 * RA 10173 (Philippine Data Privacy Act) irreversible consumer account pseudonymization.
 * Hashes normalized account numbers using SHA-256 with a server-side tenant salt
 * and organization scope before persistence or dispatch to the Python analytics service.
 */
export function hashConsumerAccount(
  accountNumber: string,
  organizationId: string,
  tenantSalt?: string,
): string {
  const normalizedAccount = accountNumber.trim().toUpperCase();
  const normalizedOrg = organizationId.trim().toLowerCase();

  if (normalizedAccount.length === 0) {
    throw new Error("Cannot hash an empty consumer account number.");
  }
  if (normalizedOrg.length === 0) {
    throw new Error("organizationId is required for RA 10173 tenant-salted hashing.");
  }

  const salt = resolveTenantSalt(tenantSalt);
  return createHash("sha256")
    .update(`${salt}:${normalizedOrg}:${normalizedAccount}`, "utf8")
    .digest("hex");
}

/**
 * Compute a deterministic SHA-256 digest over an uploaded telemetry payload buffer.
 */
export function computePayloadDigest(buffer: Uint8Array): string {
  return createHash("sha256").update(buffer).digest("hex");
}
