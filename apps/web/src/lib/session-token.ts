import { z } from "zod";

export const SESSION_COOKIE_NAME = "blackstart_session";
export const CSRF_COOKIE_NAME = "blackstart_csrf";
export const SESSION_TTL_SECONDS = 60 * 60 * 8; // 8-hour executive shift

export const AuthRoleSchema = z.enum([
  "CEO Portfolio View",
  "EC General Manager",
  "Field Auditor",
  "ERC Compliance Read-Only",
]);

export const SessionClaimsSchema = z.object({
  sub: z.uuid(),
  email: z.email(),
  fullName: z.string().min(1).max(120),
  organizationId: z.uuid(),
  organizationName: z.string().min(1).max(120),
  role: AuthRoleSchema,
  // Defaults keep sessions issued before these claims existed valid until they expire.
  isOrgAdmin: z.boolean().default(false),
  emailVerified: z.boolean().default(true),
  iat: z.number().int(),
  exp: z.number().int(),
});

export type AuthRole = z.infer<typeof AuthRoleSchema>;
export type SessionClaims = z.infer<typeof SessionClaimsSchema>;

const DEV_FALLBACK_SESSION_SECRET =
  "blackstart-dev-session-secret-change-in-production-2026";

function getSessionSecret(): string {
  const configured = process.env.BLACKSTART_SESSION_SECRET;
  if (configured !== undefined && configured.trim().length >= 32) {
    return configured;
  }
  const saltFallback = process.env.BLACKSTART_TENANT_SALT;
  if (saltFallback !== undefined && saltFallback.trim().length >= 32) {
    return saltFallback;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("BLACKSTART_SESSION_SECRET (>= 32 chars) must be set in production.");
  }
  return DEV_FALLBACK_SESSION_SECRET;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/").padEnd(
    Math.ceil(input.length / 4) * 4,
    "=",
  );
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function importHmacKey(): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const rawKey = encoder.encode(getSessionSecret());
  return crypto.subtle.importKey(
    "raw",
    toArrayBuffer(rawKey),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

/**
 * Sign a session payload using HMAC-SHA256 via Web Crypto API.
 */
export async function signSessionToken(
  claims: Omit<SessionClaims, "iat" | "exp">,
  ttlSeconds = SESSION_TTL_SECONDS,
): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const fullClaims: SessionClaims = SessionClaimsSchema.parse({
    ...claims,
    iat: nowSec,
    exp: nowSec + ttlSeconds,
  });

  const encoder = new TextEncoder();
  const payloadBytes = encoder.encode(JSON.stringify(fullClaims));
  const payloadB64 = bytesToBase64Url(payloadBytes);
  const key = await importHmacKey();
  const sigBuffer = await crypto.subtle.sign(
    "HMAC",
    key,
    toArrayBuffer(encoder.encode(payloadB64)),
  );
  const sigB64 = bytesToBase64Url(new Uint8Array(sigBuffer));
  return `${payloadB64}.${sigB64}`;
}

/**
 * Verify an HMAC-SHA256 session token and enforce expiration + Zod schema.
 */
export async function verifySessionToken(token: string | undefined): Promise<SessionClaims | null> {
  if (token === undefined || token.trim().length === 0) {
    return null;
  }

  const parts = token.split(".");
  if (parts.length !== 2) {
    return null;
  }

  const [payloadB64, sigB64] = parts;
  if (payloadB64 === undefined || sigB64 === undefined || payloadB64.length === 0 || sigB64.length === 0) {
    return null;
  }

  try {
    const encoder = new TextEncoder();
    const key = await importHmacKey();
    const sigBytes = base64UrlToBytes(sigB64);
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      toArrayBuffer(sigBytes),
      toArrayBuffer(encoder.encode(payloadB64)),
    );
    if (!valid) {
      return null;
    }

    const decodedJson = new TextDecoder().decode(base64UrlToBytes(payloadB64));
    const parsedRaw: unknown = JSON.parse(decodedJson);
    const parsed = SessionClaimsSchema.safeParse(parsedRaw);
    if (!parsed.success) {
      return null;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (parsed.data.exp <= nowSec) {
      return null;
    }

    return parsed.data;
  } catch {
    return null;
  }
}
