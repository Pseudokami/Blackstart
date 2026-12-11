import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession, verifyCsrfAndOrigin } from "@/lib/auth";
import { recordAuditEvent, saveFieldInspections } from "@/lib/persistence";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { FieldInspectionPayloadSchema } from "@/lib/schemas";

const SyncRequestSchema = z.object({
  inspections: z.array(FieldInspectionPayloadSchema).min(1).max(200),
});

export async function POST(request: Request): Promise<NextResponse> {
  const session = await getServerSession();
  if (session === null) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  if (session.role === "ERC Compliance Read-Only") {
    return NextResponse.json(
      { error: "Read-only compliance role cannot submit field inspection mutations." },
      { status: 403 },
    );
  }

  const csrf = await verifyCsrfAndOrigin(request, { requireCsrfToken: true });
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.reason }, { status: 403 });
  }

  const rate = checkRateLimit(`field-sync:${session.sub}:${getClientIp(request)}`, 40, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Field sync rate limit exceeded." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  try {
    const rawBody: unknown = await request.json();
    const parsed = SyncRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid field inspection sync payload.", issues: parsed.error.issues },
        { status: 400 },
      );
    }

    const uniqueIds = Array.from(new Set(parsed.data.inspections.map((item) => item.id)));
    const uniqueInspections = uniqueIds
      .map((id) => parsed.data.inspections.find((item) => item.id === id))
      .filter((item) => item !== undefined);

    // Rows are always written under the session's organization, never the client-supplied one.
    const stored = await saveFieldInspections(session.organizationId, uniqueInspections);
    await recordAuditEvent({
      organizationId: session.organizationId,
      actorUserId: session.sub,
      eventType: "field.sync",
      ipAddress: getClientIp(request),
    });

    return NextResponse.json(
      {
        status: "reconciled",
        organization_id: session.organizationId,
        posture: "read-only-air-gapped",
        synced_ids: uniqueIds,
        synced_count: uniqueIds.length,
        storage: stored.stored ? "postgres" : "memory",
        newly_stored_count: stored.insertedCount,
        reconciled_at: new Date().toISOString(),
      },
      { status: 200 },
    );
  } catch (error: unknown) {
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Invalid field inspection sync payload." }, { status: 400 });
    }
    return NextResponse.json({ error: "Field sync failed; inspections stay queued on the device." }, { status: 500 });
  }
}
