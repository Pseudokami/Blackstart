import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";

export async function GET(): Promise<NextResponse> {
  const session = await getServerSession();
  if (session === null) {
    return NextResponse.json({ user: null }, { status: 401 });
  }

  return NextResponse.json(
    {
      user: {
        id: session.sub,
        email: session.email,
        fullName: session.fullName,
        organizationId: session.organizationId,
        organizationName: session.organizationName,
        role: session.role,
      },
    },
    { status: 200 },
  );
}
