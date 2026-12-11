import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyCsrfAndOrigin } from "@/lib/auth";
import { MemberUpdateError, updateMember } from "@/lib/auth-store";
import { recordAuditEvent } from "@/lib/persistence";
import { getClientIp } from "@/lib/rate-limit";
import { forgetCachedAccount, requireApiSession } from "@/lib/session-guard";
import { AuthRoleSchema } from "@/lib/session-token";

const ChangesSchema = z
  .object({
    role: AuthRoleSchema.optional(),
    isOrgAdmin: z.boolean().optional(),
    active: z.boolean().optional(),
  })
  .strict();

/** Change a member's role, admin rights, or whether they can sign in. */
export async function PATCH(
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
    return NextResponse.json({ error: "Member not found." }, { status: 404 });
  }

  let changes: z.infer<typeof ChangesSchema>;
  try {
    const parsed = ChangesSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid change." }, { status: 400 });
    }
    changes = parsed.data;
  } catch {
    return NextResponse.json({ error: "Invalid change." }, { status: 400 });
  }

  try {
    const member = await updateMember(session.organizationId, session.sub, id.data, changes);
    forgetCachedAccount(member.id);
    await recordAuditEvent({
      organizationId: session.organizationId,
      actorUserId: session.sub,
      eventType: "member.update",
      ipAddress: getClientIp(request),
    });
    return NextResponse.json(
      {
        member: {
          id: member.id,
          fullName: member.fullName,
          email: member.email,
          role: member.role,
          isOrgAdmin: member.isOrgAdmin,
          emailVerified: member.emailVerified,
          active: member.active,
          createdAt: member.createdAt,
        },
      },
      { status: 200 },
    );
  } catch (error: unknown) {
    if (error instanceof MemberUpdateError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Could not update the member." }, { status: 500 });
  }
}
