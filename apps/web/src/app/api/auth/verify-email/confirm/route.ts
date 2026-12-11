import { NextResponse } from "next/server";
import { z } from "zod";
import { redeemAuthToken } from "@/lib/account-links";
import { verifyCsrfAndOrigin } from "@/lib/auth";
import { LinkTokenSchema } from "@/lib/mailer";
import { recordAuditEvent } from "@/lib/persistence";
import { consumeRateLimit, getClientIp } from "@/lib/rate-limit";
import { forgetCachedAccount } from "@/lib/session-guard";

const ConfirmSchema = z.object({ token: LinkTokenSchema });

/** Confirm an email address with the link that was sent to it. */
export async function POST(request: Request): Promise<NextResponse> {
  const originCheck = await verifyCsrfAndOrigin(request, { requireCsrfToken: false });
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }
  const clientIp = getClientIp(request);
  const rate = await consumeRateLimit(`verify-confirm:${clientIp}`, 20, 15 * 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many attempts. Please wait before trying again." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  let token: string;
  try {
    const parsed = ConfirmSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "This verification link is not valid." }, { status: 400 });
    }
    token = parsed.data.token;
  } catch {
    return NextResponse.json({ error: "This verification link is not valid." }, { status: 400 });
  }

  try {
    const result = await redeemAuthToken(token, "email_verification");
    if (!result.ok) {
      return NextResponse.json(
        {
          error:
            result.reason === "expired"
              ? "This verification link has expired or was already used. Sign in and ask for a new one."
              : "This verification link is not valid.",
        },
        { status: 410 },
      );
    }
    forgetCachedAccount(result.userId);
    await recordAuditEvent({
      organizationId: result.organizationId,
      actorUserId: result.userId,
      eventType: "auth.email.verify",
      ipAddress: clientIp,
    });
    return NextResponse.json({ status: "email_verified" }, { status: 200 });
  } catch {
    return NextResponse.json({ error: "Could not verify the address right now." }, { status: 500 });
  }
}
