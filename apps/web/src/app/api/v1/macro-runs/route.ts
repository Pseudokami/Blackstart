import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession, verifyCsrfAndOrigin } from "@/lib/auth";
import { createMacroRun, listMacroRuns } from "@/lib/governance-store";
import { runMacroStress } from "@/lib/macro-stress-server";
import { recordAuditEvent } from "@/lib/persistence";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { MacroStressRequestSchema } from "@/lib/schemas";

export const dynamic = "force-dynamic";

const SaveRequestSchema = z.object({
  label: z.string().trim().min(1, "Give the scenario a name.").max(80),
  params: MacroStressRequestSchema,
});

function parseStoredParams(raw: unknown) {
  const parsed = MacroStressRequestSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** The tenant's most recent saved scenarios. */
export async function GET(): Promise<NextResponse> {
  const session = await getServerSession();
  if (session === null) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  try {
    const runs = await listMacroRuns(session.organizationId, parseStoredParams);
    return NextResponse.json({ runs }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not load saved scenarios." }, { status: 500 });
  }
}

/** Save a scenario. The server reruns the simulation itself; client-sent results are never stored. */
export async function POST(request: Request): Promise<NextResponse> {
  const session = await getServerSession();
  if (session === null) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (session.role === "ERC Compliance Read-Only") {
    return NextResponse.json({ error: "The read-only compliance role cannot save scenarios." }, { status: 403 });
  }
  const csrf = await verifyCsrfAndOrigin(request, { requireCsrfToken: true });
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.reason }, { status: 403 });
  }
  const clientIp = getClientIp(request);
  const rate = checkRateLimit(`macro-save:${session.sub}:${clientIp}`, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many saves; wait a moment." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  let body: z.infer<typeof SaveRequestSchema>;
  try {
    const parsed = SaveRequestSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid scenario." },
        { status: 400 },
      );
    }
    body = parsed.data;
  } catch {
    return NextResponse.json({ error: "Invalid scenario." }, { status: 400 });
  }

  try {
    const result = await runMacroStress(body.params);
    const run = await createMacroRun({
      organizationId: session.organizationId,
      label: body.label,
      params: body.params,
      result,
      createdBy: session.sub,
      createdByName: session.fullName,
    });
    await recordAuditEvent({
      organizationId: session.organizationId,
      actorUserId: session.sub,
      eventType: "macro.scenario.save",
      ipAddress: clientIp,
    });
    return NextResponse.json({ run }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Could not save the scenario." }, { status: 500 });
  }
}
