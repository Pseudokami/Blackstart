import { NextResponse } from "next/server";
import { z } from "zod";
import { revokeInvitation } from "@/lib/account-links";
import { verifyCsrfAndOrigin } from "@/lib/auth";
import { recordAuditEvent } from "@/lib/persistence";
import { getClientIp } from "@/lib/rate-limit";
import { requireApiSession } from "@/lib/session-guard";

/** Revoke a pending invitation so its link stops working. */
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
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) {
    return NextResponse.json({ error: "Invitation not found." }, { status: 404 });
  }
  try {
    const revoked = await revokeInvitation(session.organizationId, id.data);
    if (!revoked) {
      return NextResponse.json({ error: "That invitation is no longer pending." }, { status: 409 });
    }
    await recordAuditEvent({
      organizationId: session.organizationId,
      actorUserId: session.sub,
      eventType: "member.invite.revoke",
      ipAddress: getClientIp(request),
    });
    return NextResponse.json({ status: "revoked" }, { status: 200 });
  } catch {
    return NextResponse.json({ error: "Could not revoke the invitation." }, { status: 500 });
  }
}
