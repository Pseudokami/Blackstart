"use client";

import { useCallback, useEffect, useState } from "react";
import { ClipboardCheck, Lock, ShieldCheck } from "lucide-react";
import { z } from "zod";
import { getCsrfHeaders } from "@/lib/csrf-client";
import { formatManilaTimestamp, formatPHPCompact } from "@/lib/ph-format";
import { useBlackstartRbac } from "@/lib/rbac";

const EvaluationSchema = z.object({
  evaluationId: z.string(),
  scenario: z.enum(["LIVE", "SIMULATED"]),
  scenarioNote: z.string().nullable(),
  decidedByName: z.string(),
  createdAt: z.string(),
  rows: z.array(
    z.object({
      ecCode: z.string(),
      trancheNumber: z.number(),
      milestoneName: z.string(),
      allocatedPhp: z.number(),
      gateStatus: z.enum(["RELEASED", "GATE_LOCKED"]),
      reasons: z.array(z.string()),
    }),
  ),
});

const ListSchema = z.object({ evaluations: z.array(EvaluationSchema) });
type Evaluation = z.infer<typeof EvaluationSchema>;

const RECORDING_ROLES = new Set(["CEO Portfolio View", "EC General Manager"]);

/**
 * Append-only log of tranche gate evaluations. "Record" asks the server to re-evaluate every
 * gate (with the simulator's values, if any) and store the outcome with who recorded it.
 */
export function TrancheDecisionLog({
  confidenceOverride,
  collectionOverride,
}: {
  confidenceOverride: number | null;
  collectionOverride: number | null;
}) {
  const { user } = useBlackstartRbac();
  const [evaluations, setEvaluations] = useState<Evaluation[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/tranche-decisions", { cache: "no-store" });
      if (res.ok) {
        const parsed = ListSchema.safeParse(await res.json());
        if (parsed.success) {
          setEvaluations(parsed.data.evaluations);
        }
      }
    } catch {
      // Leave the previous list in place.
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const canRecord = user !== null && RECORDING_ROLES.has(user.role);
  const simulated = confidenceOverride !== null || collectionOverride !== null;

  async function record(): Promise<void> {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/v1/tranche-decisions", {
        method: "POST",
        headers: getCsrfHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          confidence_override: confidenceOverride,
          collection_override: collectionOverride,
        }),
      });
      if (res.ok) {
        setMessage({ tone: "ok", text: "Gate evaluation recorded." });
        await load();
      } else {
        const body: unknown = await res.json().catch(() => null);
        setMessage({
          tone: "error",
          text:
            typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
              ? body.error
              : "Could not record the evaluation.",
        });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="border border-[rgba(160,180,210,0.14)] bg-surface/90 p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-medium text-text-primary">Gate Decision Log</h2>
          <p className="mt-1 text-xs text-text-muted">
            Each entry is re-evaluated on the server and stored append-only: it records who decided, when,
            and whether the inputs were live or simulated.
          </p>
        </div>
        {canRecord ? (
          <button
            type="button"
            onClick={() => void record()}
            disabled={busy}
            className="inline-flex shrink-0 items-center gap-1.5 border border-accent/50 bg-accent/10 px-3.5 py-2 text-xs font-semibold text-accent hover:bg-accent/20 disabled:opacity-50"
          >
            <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {busy ? "Recording…" : simulated ? "Record this simulated evaluation" : "Record current gate evaluation"}
          </button>
        ) : (
          <span className="text-xs text-text-muted">Recording is limited to the CEO and EC general managers.</span>
        )}
      </div>

      {message !== null && (
        <p role="status" className={`mt-3 text-xs ${message.tone === "ok" ? "text-pass" : "text-bleed"}`}>
          {message.text}
        </p>
      )}

      <div className="mt-4 space-y-3">
        {evaluations === null ? (
          <p className="text-xs text-text-muted">Loading decision log…</p>
        ) : evaluations.length === 0 ? (
          <p className="text-xs text-text-muted">No gate evaluations recorded yet.</p>
        ) : (
          evaluations.map((ev) => {
            const released = ev.rows.filter((r) => r.gateStatus === "RELEASED");
            const locked = ev.rows.filter((r) => r.gateStatus === "GATE_LOCKED");
            const lockedPhp = locked.reduce((acc, r) => acc + r.allocatedPhp, 0);
            return (
              <details key={ev.evaluationId} className="border border-[rgba(160,180,210,0.12)] bg-page/60 px-4 py-3">
                <summary className="flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                  <span className="tabular-nums-mono text-text-primary">{formatManilaTimestamp(new Date(ev.createdAt))}</span>
                  <span className="text-text-muted">by {ev.decidedByName}</span>
                  <span
                    className={`border px-2 py-0.5 ${ev.scenario === "LIVE" ? "border-steel/40 text-steel" : "border-warn/40 text-warn"}`}
                  >
                    {ev.scenario}
                  </span>
                  <span className="inline-flex items-center gap-1 text-pass">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    {released.length} released
                  </span>
                  <span className="inline-flex items-center gap-1 text-warn">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    {locked.length} locked ({formatPHPCompact(lockedPhp)} held)
                  </span>
                  {ev.scenarioNote !== null && <span className="text-text-muted">· {ev.scenarioNote}</span>}
                </summary>
                <ul className="mt-3 space-y-1.5 text-xs">
                  {ev.rows.map((r) => (
                    <li key={`${r.ecCode}-${r.trancheNumber}`} className="flex flex-wrap gap-x-3">
                      <span className={r.gateStatus === "RELEASED" ? "text-pass" : "text-warn"}>{r.gateStatus}</span>
                      <span className="font-semibold text-accent">{r.ecCode}</span>
                      <span className="text-text-primary">{r.milestoneName}</span>
                      {r.reasons.length > 0 && <span className="text-text-muted">— {r.reasons.join(" · ")}</span>}
                    </li>
                  ))}
                </ul>
              </details>
            );
          })
        )}
      </div>
    </div>
  );
}
