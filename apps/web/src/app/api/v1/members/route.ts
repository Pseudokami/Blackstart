import { NextResponse } from "next/server";
import { listInvitations } from "@/lib/account-links";
import { listMembers } from "@/lib/auth-store";
import { isMailConfigured } from "@/lib/mailer";
import { requireApiSession } from "@/lib/session-guard";

export const dynamic = "force-dynamic";

/** Everyone in the admin's organization, plus its invitations. */
export async function GET(): Promise<NextResponse> {
  const guard = await requireApiSession("members.manage");
  if (!guard.ok) {
    return guard.response;
  }
  const { session } = guard;
  try {
    // One after the other: each holds a pooled connection for its transaction.
    const members = await listMembers(session.organizationId);
    const invitations = await listInvitations(session.organizationId);
    return NextResponse.json(
      {
        organizationName: session.organizationName,
        currentUserId: session.sub,
        mailConfigured: isMailConfigured(),
        members: members.map((member) => ({
          id: member.id,
          fullName: member.fullName,
          email: member.email,
          role: member.role,
          isOrgAdmin: member.isOrgAdmin,
          emailVerified: member.emailVerified,
          active: member.active,
          createdAt: member.createdAt,
        })),
        invitations,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Could not load members." }, { status: 500 });
  }
}
