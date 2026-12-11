import { NextResponse } from "next/server";
import { z } from "zod";
import { deliverPasswordResetLink, type LinkDelivery } from "@/lib/account-emails";
import { verifyCsrfAndOrigin } from "@/lib/auth";
import { findAccountByEmail, normalizeEmail } from "@/lib/auth-store";
import { isMailConfigured } from "@/lib/mailer";
import { recordAuditEvent } from "@/lib/persistence";
import { consumeRateLimit, getClientIp } from "@/lib/rate-limit";

const RequestSchema = z.object({ email: z.email("Enter a valid email address.").max(160) });

/**
 * Ask for a password reset link. The answer is the same whether or not the account exists,
 * so this can't be used to find out who has an account.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const originCheck = await verifyCsrfAndOrigin(request, { requireCsrfToken: false });
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }
  const clientIp = getClientIp(request);
  const rate = await consumeRateLimit(`reset-request:${clientIp}`, 5, 15 * 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many reset requests. Please wait before trying again." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  let email: string;
  try {
    const parsed = RequestSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Enter a valid email address." }, { status: 400 });
    }
    email = normalizeEmail(parsed.data.email);
  } catch {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }

  const generic = {
    message: isMailConfigured()
      ? "If an account uses that address, a reset link is on its way. It expires in 1 hour."
      : "Email delivery isn't set up on this server yet, so ask your organization's admin for a reset link (Members screen).",
    mailConfigured: isMailConfigured(),
  };

  try {
    // At most 3 links per account per 15 minutes, so nobody can flood an inbox.
    const perAccount = await consumeRateLimit(`reset-account:${email}`, 3, 15 * 60_000);
    const account = perAccount.allowed ? await findAccountByEmail(email) : null;
    let delivery: LinkDelivery = { emailed: false };
    if (account !== null && account.active) {
      delivery = await deliverPasswordResetLink(account, request);
      await recordAuditEvent({
        organizationId: account.organizationId,
        actorUserId: account.id,
        eventType: "auth.password_reset.request",
        ipAddress: clientIp,
      });
    }
    return NextResponse.json(
      delivery.devLink === undefined ? generic : { ...generic, devLink: delivery.devLink },
      { status: 200 },
    );
  } catch {
    return NextResponse.json(generic, { status: 200 });
  }
}
