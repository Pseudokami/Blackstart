import { NextResponse } from "next/server";
import { z } from "zod";
import { attachSessionCookies, verifyCsrfAndOrigin } from "@/lib/auth";
import { authenticateUser, findAccountForAudit } from "@/lib/auth-store";
import { recordAuditEvent } from "@/lib/persistence";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { signSessionToken } from "@/lib/session-token";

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
  const rate = checkRateLimit(`login:${clientIp}`, 15, 60_000);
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
        { error: "Please provide a valid corporate email and password." },
        { status: 400 },
      );
    }

    const user = await authenticateUser(parsed.data.email, parsed.data.password);
    if (user === null) {
      const known = await findAccountForAudit(parsed.data.email);
      if (known !== null) {
        await recordAuditEvent({
          organizationId: known.organizationId,
          actorUserId: known.id,
          eventType: "auth.login.failure",
          ipAddress: clientIp,
        });
      }
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 },
      );
    }

    const token = await signSessionToken({
      sub: user.id,
      email: user.email,
      fullName: user.fullName,
      organizationId: user.organizationId,
      organizationName: user.organizationName,
      role: user.role,
    });

    await recordAuditEvent({
      organizationId: user.organizationId,
      actorUserId: user.id,
      eventType: "auth.login.success",
      ipAddress: clientIp,
    });

    const response = NextResponse.json({ user }, { status: 200 });
    attachSessionCookies(response, token);
    return response;
  } catch {
    return NextResponse.json({ error: "Authentication failed." }, { status: 500 });
  }
}
