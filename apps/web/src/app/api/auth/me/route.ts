import { NextResponse } from "next/server";
import { clearSessionCookies, refreshSessionCookie } from "@/lib/auth";
import { resolveSession } from "@/lib/session-guard";
import { signSessionToken } from "@/lib/session-token";

export const dynamic = "force-dynamic";

/**
 * The signed-in account as it stands now. When an admin changed the role or admin rights,
 * or the email was verified since sign-in, the session cookie is reissued to match, so page
 * access follows without signing out. A deactivated account or a reset password signs out.
 */
export async function GET(): Promise<NextResponse> {
  const resolution = await resolveSession();

  if (resolution.state === "signed_out") {
    const response = NextResponse.json({ user: null }, { status: 401 });
    clearSessionCookies(response);
    return response;
  }

  const session = resolution.state === "ok" ? resolution.session : resolution.claims;
  const user = {
    id: session.sub,
    email: session.email,
    fullName: session.fullName,
    organizationId: session.organizationId,
    organizationName: session.organizationName,
    role: session.role,
    isOrgAdmin: session.isOrgAdmin,
    emailVerified: session.emailVerified,
  };
  const response = NextResponse.json({ user }, { status: 200, headers: { "Cache-Control": "no-store" } });

  if (resolution.state === "ok") {
    const before = resolution.cookieClaims;
    const changed =
      before.role !== session.role ||
      before.isOrgAdmin !== session.isOrgAdmin ||
      before.emailVerified !== session.emailVerified ||
      before.fullName !== session.fullName ||
      before.organizationName !== session.organizationName;
    if (changed) {
      const token = await signSessionToken({
        sub: session.sub,
        email: session.email,
        fullName: session.fullName,
        organizationId: session.organizationId,
        organizationName: session.organizationName,
        role: session.role,
        isOrgAdmin: session.isOrgAdmin,
        emailVerified: session.emailVerified,
      });
      refreshSessionCookie(response, token);
    }
  }
  return response;
}
