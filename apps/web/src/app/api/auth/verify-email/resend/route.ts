import { NextResponse } from "next/server";
import { deliverVerificationLink } from "@/lib/account-emails";
import { verifyCsrfAndOrigin } from "@/lib/auth";
import { loadSessionAccount } from "@/lib/auth-store";
import { isMailConfigured } from "@/lib/mailer";
import { recordAuditEvent } from "@/lib/persistence";
import { consumeRateLimit, getClientIp } from "@/lib/rate-limit";
import { requireApiSession } from "@/lib/session-guard";

/** Send the signed-in account a fresh verification link. */
export async function POST(request: Request): Promise<NextResponse> {
  const guard = await requireApiSession();
  if (!guard.ok) {
    return guard.response;
  }
  const session = guard.session;
  const csrf = await verifyCsrfAndOrigin(request, { requireCsrfToken: true });
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.reason }, { status: 403 });
  }
  if (session.emailVerified) {
    return NextResponse.json({ status: "already_verified" }, { status: 200 });
  }
  const rate = await consumeRateLimit(`verify-resend:${session.sub}`, 3, 15 * 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "A link was sent recently. Check your inbox, or try again in a few minutes." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  try {
    const state = await loadSessionAccount(session.sub, session.organizationId);
    if (state === null) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    const delivery = await deliverVerificationLink(state.account, request);
    if (delivery.emailed) {
      await recordAuditEvent({
        organizationId: session.organizationId,
        actorUserId: session.sub,
        eventType: "auth.email.verification_sent",
        ipAddress: getClientIp(request),
      });
    }
    return NextResponse.json(
      {
        emailed: delivery.emailed,
        mailConfigured: isMailConfigured(),
        ...(delivery.devLink === undefined ? {} : { devLink: delivery.devLink }),
      },
      { status: 200 },
    );
  } catch {
    return NextResponse.json({ error: "Could not send a verification link right now." }, { status: 500 });
  }
}
