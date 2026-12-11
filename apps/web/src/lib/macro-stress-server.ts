import { runDeterministicMacroStress } from "@/lib/domain-engines";
import { getServerEnv } from "@/lib/env";
import {
  MacroStressResponseSchema,
  type MacroStressRequest,
  type MacroStressResponse,
} from "@/lib/schemas";

/**
 * Run the macro stress simulation server-side: the Python Monte Carlo service when it answers
 * within 1.8 s, otherwise the deterministic TypeScript engine. Used by the simulate endpoint and
 * when saving a scenario, so stored results are always computed by the server.
 */
export async function runMacroStress(params: MacroStressRequest): Promise<MacroStressResponse> {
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
      body: JSON.stringify(params),
      signal: controller.signal,
    });
    if (upstream.ok) {
      const validated = MacroStressResponseSchema.safeParse(await upstream.json());
      if (validated.success) {
        return { ...validated.data, engine_source: "fastapi-monte-carlo" };
      }
    }
  } catch {
    // Python engine offline or slow: fall through to the TypeScript engine.
  } finally {
    clearTimeout(timeout);
  }

  return runDeterministicMacroStress(params);
}
