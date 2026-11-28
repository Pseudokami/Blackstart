import { NextResponse } from "next/server";
import { getServerSession, verifyCsrfAndOrigin } from "@/lib/auth";
import { runDeterministicMacroStress } from "@/lib/domain-engines";
import { getServerEnv } from "@/lib/env";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { MacroStressRequestSchema, MacroStressResponseSchema } from "@/lib/schemas";

export async function POST(request: Request): Promise<NextResponse> {
  const session = await getServerSession();
  if (session === null) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const csrf = await verifyCsrfAndOrigin(request, { requireCsrfToken: true });
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.reason }, { status: 403 });
  }

  const rate = checkRateLimit(`macro:${session.sub}:${getClientIp(request)}`, 90, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Simulation rate limit exceeded." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  try {
    const rawJson: unknown = await request.json();
    const parsedRequest = MacroStressRequestSchema.safeParse(rawJson);

    if (!parsedRequest.success) {
      return NextResponse.json(
        { error: "Invalid macro stress parameters.", issues: parsedRequest.error.issues },
        { status: 400 },
      );
    }

    const env = getServerEnv();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1800);

    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (env.BLACKSTART_INTERNAL_API_KEY !== undefined) {
        headers["x-blackstart-internal-key"] = env.BLACKSTART_INTERNAL_API_KEY;
      }

      const upstream = await fetch(`${env.ANALYTICS_SERVICE_URL}/simulate/macro-stress`, {
        method: "POST",
        headers,
        body: JSON.stringify(parsedRequest.data),
        signal: controller.signal,
      });

      if (upstream.ok) {
        const upstreamJson: unknown = await upstream.json();
        const validated = MacroStressResponseSchema.safeParse(upstreamJson);
        if (validated.success) {
          return NextResponse.json(
            { ...validated.data, engine_source: "fastapi-monte-carlo" as const },
            { status: 200 },
          );
        }
      }
    } catch {
      // Fall back cleanly to deterministic TypeScript simulator when Python engine is offline
    } finally {
      clearTimeout(timeout);
    }

    const fallback = runDeterministicMacroStress(parsedRequest.data);
    return NextResponse.json(fallback, { status: 200 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to run macro stress simulation.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
