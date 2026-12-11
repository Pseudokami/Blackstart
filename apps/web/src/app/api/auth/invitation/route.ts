import { NextResponse } from "next/server";
import { previewInvitation } from "@/lib/account-links";
import { LinkTokenSchema } from "@/lib/mailer";
import { consumeRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** What an invitation link offers (organization, role, email), if it can still be used. */
export async function GET(request: Request): Promise<NextResponse> {
  const rate = await consumeRateLimit(`invite-preview:${getClientIp(request)}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please retry shortly." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }
  const parsed = LinkTokenSchema.safeParse(new URL(request.url).searchParams.get("token") ?? "");
  if (!parsed.success) {
    return NextResponse.json({ error: "This invitation link is not valid." }, { status: 404 });
  }
  try {
    const invitation = await previewInvitation(parsed.data);
    if (invitation === null) {
      return NextResponse.json(
        { error: "This invitation has expired, was revoked, or was already used. Ask your admin for a new one." },
        { status: 410 },
      );
    }
    return NextResponse.json({ invitation }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not check this invitation right now." }, { status: 500 });
  }
}
