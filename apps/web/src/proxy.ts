import { NextResponse, type NextRequest } from "next/server";
import { canOpenScreen, homePathForRole, screenForPath } from "@/lib/access";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/session-token";

/**
 * First gate for every page and API request. Pages are checked against the role in the
 * signed session cookie (reissued by /api/auth/me when an admin changes it). API routes
 * then check the account's live state themselves (lib/session-guard.ts).
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;
  const sessionToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const claims = await verifySessionToken(sessionToken);

  if (pathname.startsWith("/api/v1/")) {
    if (claims === null) {
      return NextResponse.json(
        { error: "Authentication required. Please sign in to access Blackstart APIs." },
        { status: 401 },
      );
    }
    return NextResponse.next();
  }

  if (pathname === "/dashboard" || pathname.startsWith("/dashboard/") || pathname === "/field" || pathname.startsWith("/field/")) {
    if (claims === null) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }
    const home = homePathForRole(claims.role);
    const screen = screenForPath(pathname);
    if (screen === null) {
      // "/dashboard" itself, or an unknown dashboard path: go to this role's home screen.
      return pathname === "/dashboard" ? NextResponse.redirect(new URL(home, request.url)) : NextResponse.next();
    }
    if (!canOpenScreen(claims, screen)) {
      const homeUrl = new URL(home, request.url);
      homeUrl.searchParams.set("denied", screen);
      return NextResponse.redirect(homeUrl);
    }
    return NextResponse.next();
  }

  // An invitation link stays reachable while signed in: accepting it signs in as the new account.
  const isInvitation = pathname === "/signup" && request.nextUrl.searchParams.has("invite");
  if ((pathname === "/login" || pathname === "/signup") && claims !== null && !isInvitation) {
    return NextResponse.redirect(new URL(homePathForRole(claims.role), request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard", "/dashboard/:path*", "/field", "/field/:path*", "/api/v1/:path*", "/login", "/signup"],
};
