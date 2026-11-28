import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/session-token";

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

  if (pathname.startsWith("/dashboard") || pathname.startsWith("/field")) {
    if (claims === null) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next();
  }

  if ((pathname === "/login" || pathname === "/signup") && claims !== null) {
    return NextResponse.redirect(new URL("/dashboard/macro-shield", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/field/:path*", "/api/v1/:path*", "/login", "/signup"],
};
