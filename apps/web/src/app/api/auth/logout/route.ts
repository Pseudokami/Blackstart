import { NextResponse } from "next/server";
import { clearSessionCookies, getServerSession, verifyCsrfAndOrigin } from "@/lib/auth";
import { recordAuditEvent } from "@/lib/persistence";
import { getClientIp } from "@/lib/rate-limit";

export async function POST(request: Request): Promise<NextResponse> {
  const originCheck = await verifyCsrfAndOrigin(request, { requireCsrfToken: false });
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }

  const session = await getServerSession();
  if (session !== null) {
    await recordAuditEvent({
      organizationId: session.organizationId,
      actorUserId: session.sub,
      eventType: "auth.logout",
      ipAddress: getClientIp(request),
    });
  }

  const response = NextResponse.json({ status: "signed_out" }, { status: 200 });
  clearSessionCookies(response);
  return response;
}
