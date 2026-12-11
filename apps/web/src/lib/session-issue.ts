import { NextResponse } from "next/server";
import { attachSessionCookies } from "@/lib/auth";
import type { AccountRecord } from "@/lib/auth-store";
import { signSessionToken } from "@/lib/session-token";

/** The account fields the browser may see. */
export function publicAccount(account: AccountRecord): {
  id: string;
  email: string;
  fullName: string;
  organizationId: string;
  organizationName: string;
  role: AccountRecord["role"];
  isOrgAdmin: boolean;
  emailVerified: boolean;
} {
  return {
    id: account.id,
    email: account.email,
    fullName: account.fullName,
    organizationId: account.organizationId,
    organizationName: account.organizationName,
    role: account.role,
    isOrgAdmin: account.isOrgAdmin,
    emailVerified: account.emailVerified,
  };
}

/** A JSON response that also signs the account in (session + CSRF cookies). */
export async function respondWithSession(
  account: AccountRecord,
  body: Record<string, unknown>,
  status: number,
): Promise<NextResponse> {
  const token = await signSessionToken({
    sub: account.id,
    email: account.email,
    fullName: account.fullName,
    organizationId: account.organizationId,
    organizationName: account.organizationName,
    role: account.role,
    isOrgAdmin: account.isOrgAdmin,
    emailVerified: account.emailVerified,
  });
  const response = NextResponse.json(body, { status });
  attachSessionCookies(response, token);
  return response;
}
