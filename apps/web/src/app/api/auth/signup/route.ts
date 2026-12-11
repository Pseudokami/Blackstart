import { NextResponse } from "next/server";
import { z } from "zod";
import { deliverVerificationLink, type LinkDelivery } from "@/lib/account-emails";
import { acceptInvitation, InvitationError } from "@/lib/account-links";
import { verifyCsrfAndOrigin } from "@/lib/auth";
import { createOrganizationWithFounder, DuplicateAccountError, type AccountRecord } from "@/lib/auth-store";
import { LinkTokenSchema } from "@/lib/mailer";
import { NewPasswordSchema } from "@/lib/password-policy";
import { recordAuditEvent } from "@/lib/persistence";
import { consumeRateLimit, getClientIp } from "@/lib/rate-limit";
import { publicAccount, respondWithSession } from "@/lib/session-issue";

/**
 * Two ways in, and neither lets the person pick a role:
 * - create a new organization: the founder becomes its admin, with the role that matches
 *   the organization type, and must verify their email before signing anything;
 * - accept an invitation: the role is the one the inviting admin chose.
 */

const FullNameSchema = z.string().trim().min(2, "Full name is required.").max(120);

const NewOrganizationSchema = z.object({
  fullName: FullNameSchema,
  email: z.email("Enter a valid work email address.").max(160),
  organizationName: z.string().trim().min(2, "Organization name is required.").max(120),
  organizationType: z.enum(["du_sponsor", "ec_partner", "erc_observer"], {
    error: "Choose what kind of organization this is.",
  }),
  password: NewPasswordSchema,
});

const AcceptInvitationSchema = z.object({
  inviteToken: LinkTokenSchema,
  fullName: FullNameSchema,
  password: NewPasswordSchema,
});

function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid sign-up details.";
}

export async function POST(request: Request): Promise<NextResponse> {
  const originCheck = await verifyCsrfAndOrigin(request, { requireCsrfToken: false });
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }

  const clientIp = getClientIp(request);
  const rate = await consumeRateLimit(`signup:${clientIp}`, 10, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many sign-up attempts. Please retry shortly." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid sign-up details." }, { status: 400 });
  }

  const isInvitation = typeof rawBody === "object" && rawBody !== null && "inviteToken" in rawBody;

  try {
    let account: AccountRecord;
    let verification: LinkDelivery | null = null;

    if (isInvitation) {
      const parsed = AcceptInvitationSchema.safeParse(rawBody);
      if (!parsed.success) {
        return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 });
      }
      account = await acceptInvitation({
        token: parsed.data.inviteToken,
        fullName: parsed.data.fullName,
        password: parsed.data.password,
      });
      await recordAuditEvent({
        organizationId: account.organizationId,
        actorUserId: account.id,
        eventType: "member.invite.accept",
        ipAddress: clientIp,
      });
    } else {
      const parsed = NewOrganizationSchema.safeParse(rawBody);
      if (!parsed.success) {
        return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 });
      }
      account = await createOrganizationWithFounder(parsed.data);
      await recordAuditEvent({
        organizationId: account.organizationId,
        actorUserId: account.id,
        eventType: "org.create",
        ipAddress: clientIp,
      });
      verification = await deliverVerificationLink(account, request);
      if (verification.emailed) {
        await recordAuditEvent({
          organizationId: account.organizationId,
          actorUserId: account.id,
          eventType: "auth.email.verification_sent",
          ipAddress: clientIp,
        });
      }
    }

    await recordAuditEvent({
      organizationId: account.organizationId,
      actorUserId: account.id,
      eventType: "auth.signup",
      ipAddress: clientIp,
    });
    return await respondWithSession(account, { user: publicAccount(account), verification }, 201);
  } catch (error: unknown) {
    if (error instanceof DuplicateAccountError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    if (error instanceof InvitationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Unable to register account right now." }, { status: 500 });
  }
}
