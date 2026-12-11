import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyCsrfAndOrigin } from "@/lib/auth";
import { authenticateUser, findAccountForAudit } from "@/lib/auth-store";
import { recordAuditEvent } from "@/lib/persistence";
import { consumeRateLimit, getClientIp } from "@/lib/rate-limit";
import { forgetCachedAccount } from "@/lib/session-guard";
import { publicAccount, respondWithSession } from "@/lib/session-issue";

const LoginPayloadSchema = z.object({
  email: z.email("Enter a valid email address.").max(160),
  password: z.string().min(1, "Password is required.").max(128),
});

export async function POST(request: Request): Promise<NextResponse> {
  const originCheck = await verifyCsrfAndOrigin(request, { requireCsrfToken: false });
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }

  const clientIp = getClientIp(request);
  const rate = await consumeRateLimit(`login:${clientIp}`, 15, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many login attempts. Please wait before retrying." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  try {
    const rawBody: unknown = await request.json();
    const parsed = LoginPayloadSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please provide a valid email and password." },
        { status: 400 },
      );
    }

    // Also limit attempts per account, so spreading guesses across IPs doesn't help.
    const accountRate = await consumeRateLimit(`login-account:${parsed.data.email.trim().toLowerCase()}`, 10, 15 * 60_000);
    if (!accountRate.allowed) {
      return NextResponse.json(
        { error: "Too many attempts for this account. Wait a few minutes, or reset your password." },
        { status: 429, headers: { "Retry-After": String(accountRate.retryAfterSeconds) } },
      );
    }

    const result = await authenticateUser(parsed.data.email, parsed.data.password);
    if (result.status !== "ok") {
      const known = await findAccountForAudit(parsed.data.email);
      if (known !== null) {
        await recordAuditEvent({
          organizationId: known.organizationId,
          actorUserId: known.id,
          eventType: "auth.login.failure",
          ipAddress: clientIp,
        });
      }
      return result.status === "deactivated"
        ? NextResponse.json(
            { error: "This account has been deactivated. Contact your organization's admin." },
            { status: 403 },
          )
        : NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    const { account } = result;
    forgetCachedAccount(account.id);
    await recordAuditEvent({
      organizationId: account.organizationId,
      actorUserId: account.id,
      eventType: "auth.login.success",
      ipAddress: clientIp,
    });
    return await respondWithSession(account, { user: publicAccount(account) }, 200);
  } catch {
    return NextResponse.json({ error: "Authentication failed." }, { status: 500 });
  }
}
