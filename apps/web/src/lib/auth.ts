import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import {
  CSRF_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  verifySessionToken,
  type SessionClaims,
} from "@/lib/session-token";

const SCRYPT_KEYLEN = 64;

/**
 * Hash a password using Node.js scrypt with a unique 16-byte random salt.
 */
export function hashPassword(password: string): string {
  const saltHex = randomBytes(16).toString("hex");
  const derived = scryptSync(password, saltHex, SCRYPT_KEYLEN).toString("hex");
  return `scrypt$${saltHex}$${derived}`;
}

/**
 * Verify a plaintext password against a stored scrypt hash using constant-time comparison.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, saltHex, expectedHex] = parts;
  if (saltHex === undefined || expectedHex === undefined) {
    return false;
  }

  try {
    const expectedBuf = Buffer.from(expectedHex, "hex");
    const derivedBuf = scryptSync(password, saltHex, expectedBuf.length);
    if (derivedBuf.length !== expectedBuf.length) {
      return false;
    }
    return timingSafeEqual(derivedBuf, expectedBuf);
  } catch {
    return false;
  }
}

/**
 * Read and cryptographically verify the current request's HttpOnly session cookie.
 */
export async function getServerSession(): Promise<SessionClaims | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

/**
 * Constant-time string comparison for CSRF double-submit tokens.
 */
function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

/**
 * Verify Origin/Host same-origin policy and double-submit CSRF cookie + header.
 */
export async function verifyCsrfAndOrigin(
  request: Request,
  options: { requireCsrfToken?: boolean } = {},
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const originHeader = request.headers.get("origin");
  const hostHeader = request.headers.get("host");

  if (originHeader !== null && hostHeader !== null) {
    try {
      const originUrl = new URL(originHeader);
      if (originUrl.host !== hostHeader) {
        return { ok: false, reason: "Cross-origin request rejected." };
      }
    } catch {
      return { ok: false, reason: "Malformed Origin header." };
    }
  }

  if (options.requireCsrfToken !== false) {
    const cookieStore = await cookies();
    const csrfCookie = cookieStore.get(CSRF_COOKIE_NAME)?.value;
    const csrfHeader = request.headers.get("x-csrf-token");

    if (
      csrfCookie === undefined ||
      csrfHeader === null ||
      csrfCookie.length < 16 ||
      !safeEqualString(csrfCookie, csrfHeader)
    ) {
      return { ok: false, reason: "Invalid or missing CSRF token." };
    }
  }

  return { ok: true };
}

export function attachSessionCookies(response: NextResponse, signedToken: string): void {
  const isProd = process.env.NODE_ENV === "production";
  const csrfToken = randomBytes(24).toString("hex");

  response.cookies.set(SESSION_COOKIE_NAME, signedToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });

  // Readable by client JS solely to echo in x-csrf-token header (double-submit pattern)
  response.cookies.set(CSRF_COOKIE_NAME, csrfToken, {
    httpOnly: false,
    sameSite: "lax",
    secure: isProd,
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

/** Replace only the session cookie (same CSRF token), after the account's details changed. */
export function refreshSessionCookie(response: NextResponse, signedToken: string): void {
  response.cookies.set(SESSION_COOKIE_NAME, signedToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearSessionCookies(response: NextResponse): void {
  const isProd = process.env.NODE_ENV === "production";
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    path: "/",
    maxAge: 0,
  });
  response.cookies.set(CSRF_COOKIE_NAME, "", {
    httpOnly: false,
    sameSite: "lax",
    secure: isProd,
    path: "/",
    maxAge: 0,
  });
}
