import { NextResponse } from "next/server";
import { z } from "zod";
import { redeemAuthToken } from "@/lib/account-links";
import { verifyCsrfAndOrigin } from "@/lib/auth";
import { LinkTokenSchema } from "@/lib/mailer";
import { NewPasswordSchema } from "@/lib/password-policy";
import { recordAuditEvent } from "@/lib/persistence";
import { consumeRateLimit, getClientIp } from "@/lib/rate-limit";
import { forgetCachedAccount } from "@/lib/session-guard";

const ConfirmSchema = z.object({ token: LinkTokenSchema, password: NewPasswordSchema });

/** Set a new password with a reset link. Every existing session for the account ends. */
export async function POST(request: Request): Promise<NextResponse> {
  const originCheck = await verifyCsrfAndOrigin(request, { requireCsrfToken: false });
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }
  const clientIp = getClientIp(request);
  const rate = await consumeRateLimit(`reset-confirm:${clientIp}`, 10, 15 * 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many attempts. Please wait before trying again." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  let input: z.infer<typeof ConfirmSchema>;
  try {
    const parsed = ConfirmSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request." }, { status: 400 });
    }
    input = parsed.data;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  try {
    const result = await redeemAuthToken(input.token, "password_reset", input.password);
    if (!result.ok) {
      return NextResponse.json(
        {
          error:
            result.reason === "expired"
              ? "This reset link has expired or was already used. Ask for a new one."
              : "This reset link is not valid.",
        },
        { status: 410 },
      );
    }
    forgetCachedAccount(result.userId);
    await recordAuditEvent({
      organizationId: result.organizationId,
      actorUserId: result.userId,
      eventType: "auth.password_reset.complete",
      ipAddress: clientIp,
    });
    return NextResponse.json({ status: "password_updated" }, { status: 200 });
  } catch {
    return NextResponse.json({ error: "Could not update the password right now." }, { status: 500 });
  }
}
