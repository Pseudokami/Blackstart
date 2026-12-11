import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession, verifyCsrfAndOrigin } from "@/lib/auth";
import { listGateEvaluations, recordGateEvaluation } from "@/lib/governance-store";
import { recordAuditEvent } from "@/lib/persistence";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { evaluateTranches } from "@/lib/tranche-evaluation";

export const dynamic = "force-dynamic";

const RecordRequestSchema = z.object({
  confidence_override: z.number().min(0).max(100).nullable().default(null),
  collection_override: z.number().min(0).max(100).nullable().default(null),
  note: z.string().trim().max(200).optional(),
});

/** The tenant's most recent recorded gate evaluations. */
export async function GET(): Promise<NextResponse> {
  const session = await getServerSession();
  if (session === null) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  try {
    const evaluations = await listGateEvaluations(session.organizationId);
    return NextResponse.json({ evaluations }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not load the decision log." }, { status: 500 });
  }
}

/**
 * Record the current gate evaluation for every tranche. The server re-evaluates the gates from
 * the tranche data and the (optional) simulated values; results sent by the client are ignored.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const session = await getServerSession();
  if (session === null) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (session.role === "ERC Compliance Read-Only" || session.role === "Field Auditor") {
    return NextResponse.json(
      { error: "Only the CEO portfolio view or an EC general manager can record gate decisions." },
      { status: 403 },
    );
  }
  const csrf = await verifyCsrfAndOrigin(request, { requireCsrfToken: true });
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.reason }, { status: 403 });
  }
  const clientIp = getClientIp(request);
  const rate = checkRateLimit(`gate-record:${session.sub}:${clientIp}`, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many recordings; wait a moment." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  let body: z.infer<typeof RecordRequestSchema>;
  try {
    const parsed = RecordRequestSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid gate evaluation request." }, { status: 400 });
    }
    body = parsed.data;
  } catch {
    return NextResponse.json({ error: "Invalid gate evaluation request." }, { status: 400 });
  }

  const simulated = body.confidence_override !== null || body.collection_override !== null;
  const notes: string[] = [];
  if (body.confidence_override !== null) {
    notes.push(`data confidence set to ${body.confidence_override.toFixed(1)}%`);
  }
  if (body.collection_override !== null) {
    notes.push(`collection efficiency set to ${body.collection_override.toFixed(1)}%`);
  }
  if (body.note !== undefined && body.note.length > 0) {
    notes.push(body.note);
  }

  try {
    const tranches = evaluateTranches({
      confidenceOverride: body.confidence_override,
      collectionOverride: body.collection_override,
    });
    const evaluation = await recordGateEvaluation({
      organizationId: session.organizationId,
      tranches,
      scenario: simulated ? "SIMULATED" : "LIVE",
      scenarioNote: notes.length > 0 ? notes.join("; ") : null,
      decidedBy: session.sub,
      decidedByName: session.fullName,
    });
    await recordAuditEvent({
      organizationId: session.organizationId,
      actorUserId: session.sub,
      eventType: "tranche.evaluation.record",
      ipAddress: clientIp,
    });
    return NextResponse.json({ evaluation }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Could not record the gate evaluation." }, { status: 500 });
  }
}
