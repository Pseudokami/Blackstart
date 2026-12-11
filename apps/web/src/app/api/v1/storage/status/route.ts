import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { getDatabaseStatus } from "@/lib/persistence";

export const dynamic = "force-dynamic";

/** Storage status for the signed-in tenant: backend, connectivity and row counts (RLS-scoped). */
export async function GET(): Promise<NextResponse> {
  const session = await getServerSession();
  if (session === null) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const status = await getDatabaseStatus(session.organizationId);
  return NextResponse.json(status, { status: 200, headers: { "Cache-Control": "no-store" } });
}
