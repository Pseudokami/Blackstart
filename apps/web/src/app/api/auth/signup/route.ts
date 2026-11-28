import { NextResponse } from "next/server";
import { z } from "zod";
import { attachSessionCookies, verifyCsrfAndOrigin } from "@/lib/auth";
import { createUserAccount } from "@/lib/auth-store";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { AuthRoleSchema, signSessionToken } from "@/lib/session-token";

const SignupPayloadSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required.").max(120),
  email: z.email("Enter a valid corporate email address.").max(160),
  organizationName: z.string().trim().min(2, "Organization name is required.").max(120),
  role: AuthRoleSchema,
  password: z
    .string()
    .min(10, "Password must be at least 10 characters.")
    .max(128)
    .regex(/[A-Z]/, "Password must include an uppercase letter.")
    .regex(/[a-z]/, "Password must include a lowercase letter.")
    .regex(/[0-9]/, "Password must include a number.")
    .regex(/[^A-Za-z0-9]/, "Password must include a symbol."),
});

export async function POST(request: Request): Promise<NextResponse> {
  const originCheck = await verifyCsrfAndOrigin(request, { requireCsrfToken: false });
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }

  const clientIp = getClientIp(request);
  const rate = checkRateLimit(`signup:${clientIp}`, 10, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many sign-up attempts. Please retry shortly." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  try {
    const rawBody: unknown = await request.json();
    const parsed = SignupPayloadSchema.safeParse(rawBody);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        { error: firstIssue ? firstIssue.message : "Invalid sign-up payload." },
        { status: 400 },
      );
    }

    const user = createUserAccount(parsed.data);
    const token = await signSessionToken({
      sub: user.id,
      email: user.email,
      fullName: user.fullName,
      organizationId: user.organizationId,
      organizationName: user.organizationName,
      role: user.role,
    });

    const response = NextResponse.json({ user }, { status: 201 });
    attachSessionCookies(response, token);
    return response;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unable to register account.";
    return NextResponse.json({ error: message }, { status: 409 });
  }
}
