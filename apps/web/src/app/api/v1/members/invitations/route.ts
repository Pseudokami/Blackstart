import { NextResponse } from "next/server";
import { z } from "zod";
import { deliverInvitation } from "@/lib/account-emails";
import { createInvitation } from "@/lib/account-links";
import { verifyCsrfAndOrigin } from "@/lib/auth";
import { DuplicateAccountError } from "@/lib/auth-store";
import { recordAuditEvent } from "@/lib/persistence";
import { consumeRateLimit, getClientIp } from "@/lib/rate-limit";
import { requireApiSession } from "@/lib/session-guard";
import { AuthRoleSchema } from "@/lib/session-token";

const InviteSchema = z.object({
  email: z.email("Enter a valid email address.").max(160),
  role: AuthRoleSchema,
});

/** Invite someone to the organization with a role the admin chooses. */
export async function POST(request: Request): Promise<NextResponse> {
  const guard = await requireApiSession("members.manage");
  if (!guard.ok) {
    return guard.response;
  }
  const { session } = guard;
  const csrf = await verifyCsrfAndOrigin(request, { requireCsrfToken: true });
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.reason }, { status: 403 });
  }
  const clientIp = getClientIp(request);
  const rate = await consumeRateLimit(`invite:${session.sub}`, 30, 60 * 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many invitations in the last hour." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  let input: z.infer<typeof InviteSchema>;
  try {
    const parsed = InviteSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid invitation." }, { status: 400 });
    }
    input = parsed.data;
  } catch {
    return NextResponse.json({ error: "Invalid invitation." }, { status: 400 });
  }

  try {
    const { invitation, token } = await createInvitation({
      organizationId: session.organizationId,
      email: input.email,
      role: input.role,
      invitedBy: session.sub,
    });
    const delivery = await deliverInvitation({
      email: invitation.email,
      role: invitation.role,
      token,
      organizationName: session.organizationName,
      invitedByName: session.fullName,
      request,
    });
    await recordAuditEvent({
      organizationId: session.organizationId,
      actorUserId: session.sub,
      eventType: "member.invite",
      ipAddress: clientIp,
    });
    return NextResponse.json(
      { invitation, inviteUrl: delivery.url, emailed: delivery.emailed },
      { status: 201 },
    );
  } catch (error: unknown) {
    if (error instanceof DuplicateAccountError) {
      return NextResponse.json({ error: "Someone already has an account with this email." }, { status: 409 });
    }
    return NextResponse.json({ error: "Could not create the invitation." }, { status: 500 });
  }
}
