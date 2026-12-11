import { NextResponse } from "next/server";
import { z } from "zod";
import { adminPasswordResetLink } from "@/lib/account-emails";
import { verifyCsrfAndOrigin } from "@/lib/auth";
import { loadSessionAccount } from "@/lib/auth-store";
import { recordAuditEvent } from "@/lib/persistence";
import { consumeRateLimit, getClientIp } from "@/lib/rate-limit";
import { requireApiSession } from "@/lib/session-guard";

/**
 * Make a one-hour password reset link for a member, for the admin to pass on over a channel
 * they trust. Works without email delivery.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const guard = await requireApiSession("members.manage");
  if (!guard.ok) {
    return guard.response;
  }
  const { session } = guard;
  const csrf = await verifyCsrfAndOrigin(request, { requireCsrfToken: true });
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.reason }, { status: 403 });
  }
  const rate = await consumeRateLimit(`admin-reset:${session.sub}`, 20, 60 * 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many reset links in the last hour." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) {
    return NextResponse.json({ error: "Member not found." }, { status: 404 });
  }
  if (id.data === session.sub) {
    return NextResponse.json(
      { error: "Use “Forgot password” on the sign-in page to reset your own password." },
      { status: 400 },
    );
  }

  try {
    const state = await loadSessionAccount(id.data, session.organizationId);
    if (state === null) {
      return NextResponse.json({ error: "Member not found." }, { status: 404 });
    }
    if (!state.account.active) {
      return NextResponse.json({ error: "Reactivate this member first." }, { status: 409 });
    }
    const link = await adminPasswordResetLink(state.account, session.sub, request);
    await recordAuditEvent({
      organizationId: session.organizationId,
      actorUserId: session.sub,
      eventType: "member.reset_link",
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ resetUrl: link.url, expiresAt: link.expiresAt }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Could not create a reset link." }, { status: 500 });
  }
}
