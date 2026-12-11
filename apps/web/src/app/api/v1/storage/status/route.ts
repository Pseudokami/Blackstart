import { NextResponse } from "next/server";
import { getDatabaseStatus } from "@/lib/persistence";
import { requireApiSession } from "@/lib/session-guard";

export const dynamic = "force-dynamic";

/** Storage status for the signed-in tenant: backend, connectivity and row counts (RLS-scoped). */
export async function GET(): Promise<NextResponse> {
  const guard = await requireApiSession("storage.view");
  if (!guard.ok) {
    return guard.response;
  }
  const session = guard.session;
  const status = await getDatabaseStatus(session.organizationId);
  return NextResponse.json(status, { status: 200, headers: { "Cache-Control": "no-store" } });
}
