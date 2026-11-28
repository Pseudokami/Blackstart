import { NextResponse } from "next/server";
import { clearSessionCookies, verifyCsrfAndOrigin } from "@/lib/auth";

export async function POST(request: Request): Promise<NextResponse> {
  const originCheck = await verifyCsrfAndOrigin(request, { requireCsrfToken: false });
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }

  const response = NextResponse.json({ status: "signed_out" }, { status: 200 });
  clearSessionCookies(response);
  return response;
}
