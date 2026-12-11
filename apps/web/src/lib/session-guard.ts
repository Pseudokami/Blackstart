import { NextResponse } from "next/server";
import { CAPABILITIES_NEEDING_VERIFIED_EMAIL, hasCapability, type Capability } from "@/lib/access";
import { getServerSession } from "@/lib/auth";
import { loadSessionAccount, type SessionAccountState } from "@/lib/auth-store";
import type { SessionClaims } from "@/lib/session-token";

/**
 * A session cookie proves who signed in and when. Whether that person still has access,
 * and with which role, comes from the account itself: an admin can change a role or
 * deactivate a member, and a password reset ends older sessions. Account state is cached
 * per server instance for a few seconds to keep API calls fast.
 */

const CACHE_TTL_MS = 15_000;

interface CacheEntry {
  expiresAt: number;
  state: SessionAccountState | null;
}

const globalForSessions = globalThis as typeof globalThis & {
  __blackstartSessionCache?: Map<string, CacheEntry>;
};

function getCache(): Map<string, CacheEntry> {
  if (globalForSessions.__blackstartSessionCache === undefined) {
    globalForSessions.__blackstartSessionCache = new Map();
  }
  return globalForSessions.__blackstartSessionCache;
}

/** Drop a cached account so this instance sees a change immediately. */
export function forgetCachedAccount(userId: string): void {
  getCache().delete(userId);
}

export type SessionResolution =
  | { state: "ok"; session: SessionClaims; cookieClaims: SessionClaims }
  | { state: "signed_out" }
  | { state: "unavailable"; claims: SessionClaims };

/** The signed-in session with the account's current role, admin rights and verification. */
export async function resolveSession(): Promise<SessionResolution> {
  const claims = await getServerSession();
  if (claims === null) {
    return { state: "signed_out" };
  }

  const cache = getCache();
  const now = Date.now();
  let entry = cache.get(claims.sub);
  if (entry === undefined || entry.expiresAt <= now) {
    let state: SessionAccountState | null | undefined;
    // One retry: a pooled connection can drop between requests.
    for (let attempt = 0; attempt < 2 && state === undefined; attempt += 1) {
      try {
        state = await loadSessionAccount(claims.sub, claims.organizationId);
      } catch {
        if (attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 150));
        }
      }
    }
    if (state === undefined) {
      return { state: "unavailable", claims };
    }
    entry = { expiresAt: now + CACHE_TTL_MS, state };
    cache.set(claims.sub, entry);
  }

  const state = entry.state;
  if (state === null || !state.account.active) {
    return { state: "signed_out" };
  }
  if (state.passwordChangedAtMs !== null && Math.floor(state.passwordChangedAtMs / 1000) > claims.iat) {
    return { state: "signed_out" };
  }

  const { account } = state;
  return {
    state: "ok",
    cookieClaims: claims,
    session: {
      ...claims,
      fullName: account.fullName,
      organizationName: account.organizationName,
      role: account.role,
      isOrgAdmin: account.isOrgAdmin,
      emailVerified: account.emailVerified,
    },
  };
}

export type ApiGuardResult = { ok: true; session: SessionClaims } | { ok: false; response: NextResponse };

/**
 * Gate an API route: signed in, account still active, and (when given) allowed to use
 * `capability`. Capabilities that change shared records also need a verified email.
 */
export async function requireApiSession(capability?: Capability): Promise<ApiGuardResult> {
  const resolution = await resolveSession();
  if (resolution.state === "signed_out") {
    return {
      ok: false,
      response: NextResponse.json({ error: "Authentication required. Please sign in again." }, { status: 401 }),
    };
  }
  if (resolution.state === "unavailable") {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Could not confirm your account right now. Please retry." },
        { status: 503, headers: { "Retry-After": "5" } },
      ),
    };
  }

  const { session } = resolution;
  if (capability !== undefined) {
    if (!hasCapability(session, capability)) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: `Your role (${session.role}) can't do this.` },
          { status: 403 },
        ),
      };
    }
    if (CAPABILITIES_NEEDING_VERIFIED_EMAIL.has(capability) && !session.emailVerified) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Verify your email address first. Use the link we sent, or ask for a new one." },
          { status: 403 },
        ),
      };
    }
  }
  return { ok: true, session };
}
