import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyCsrfAndOrigin } from "@/lib/auth";
import {
  canonicalErcReportFigures,
  currentManilaReportPeriod,
  SIGNATORY_SLOTS,
} from "@/lib/erc-report";
import { createSignoff, DuplicateSignoffError, listSignoffs } from "@/lib/governance-store";
import { isDatabaseConfigured } from "@/lib/db";
import { recordAuditEvent } from "@/lib/persistence";
import { consumeRateLimit, getClientIp } from "@/lib/rate-limit";
import { requireApiSession } from "@/lib/session-guard";

export const dynamic = "force-dynamic";

const SignRequestSchema = z.object({
  slot: z.enum(["PREPARED", "REVIEWED", "APPROVED", "NOTED"]),
});

function reportDigest(period: string): string {
  return createHash("sha256").update(canonicalErcReportFigures(period), "utf8").digest("hex");
}

/** Sign-offs for the current reporting month, plus the fingerprint of the report as it stands now. */
export async function GET(): Promise<NextResponse> {
  const guard = await requireApiSession("erc.view");
  if (!guard.ok) {
    return guard.response;
  }
  const session = guard.session;
  try {
    const period = currentManilaReportPeriod();
    const signoffs = await listSignoffs(session.organizationId, period);
    return NextResponse.json(
      {
        report_period: period,
        report_digest: reportDigest(period),
        storage: isDatabaseConfigured() ? "postgres" : "memory",
        signoffs,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Could not load sign-offs." }, { status: 500 });
  }
}

/** Sign one line of the report. Each line can only be signed by its matching role, once per month. */
export async function POST(request: Request): Promise<NextResponse> {
  const guard = await requireApiSession("erc.sign");
  if (!guard.ok) {
    return guard.response;
  }
  const session = guard.session;
  const csrf = await verifyCsrfAndOrigin(request, { requireCsrfToken: true });
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.reason }, { status: 403 });
  }
  const clientIp = getClientIp(request);
  const rate = await consumeRateLimit(`signoff:${session.sub}:${clientIp}`, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many sign-off attempts." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  let slot: z.infer<typeof SignRequestSchema>["slot"];
  try {
    const parsed = SignRequestSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Unknown sign-off line." }, { status: 400 });
    }
    slot = parsed.data.slot;
  } catch {
    return NextResponse.json({ error: "Invalid sign-off request." }, { status: 400 });
  }

  const slotSpec = SIGNATORY_SLOTS.find((s) => s.slot === slot);
  if (slotSpec === undefined || slotSpec.role !== session.role) {
    return NextResponse.json(
      { error: `Only the ${slotSpec?.role ?? "assigned"} role can sign the "${slotSpec?.title ?? slot}" line.` },
      { status: 403 },
    );
  }

  try {
    const period = currentManilaReportPeriod();
    const signoff = await createSignoff({
      organizationId: session.organizationId,
      reportPeriod: period,
      slot,
      signerUserId: session.sub,
      signerName: session.fullName,
      signerRole: session.role,
      reportDigest: reportDigest(period),
      ipAddress: clientIp,
    });
    await recordAuditEvent({
      organizationId: session.organizationId,
      actorUserId: session.sub,
      eventType: "erc.signoff",
      ipAddress: clientIp,
    });
    return NextResponse.json({ signoff }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof DuplicateSignoffError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    return NextResponse.json({ error: "Could not record the sign-off." }, { status: 500 });
  }
}
