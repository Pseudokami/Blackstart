"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { History, Save } from "lucide-react";
import { z } from "zod";
import { getCsrfHeaders } from "@/lib/csrf-client";
import { formatManilaTimestamp, formatPHPCompact } from "@/lib/ph-format";
import { hasCapability } from "@/lib/access";
import { useBlackstartRbac } from "@/lib/rbac";
import { MacroStressRequestSchema, type MacroStressRequest } from "@/lib/schemas";

const RunSchema = z.object({
  id: z.string(),
  label: z.string(),
  params: MacroStressRequestSchema,
  safeCapexCeilingPhp: z.number(),
  capexP10Php: z.number(),
  capexP50Php: z.number(),
  capexP90Php: z.number(),
  gridAlertStatus: z.string(),
  paxSilicaDrawMw: z.number(),
  engineSource: z.string(),
  createdByName: z.string(),
  createdAt: z.string(),
});
const ListSchema = z.object({ runs: z.array(RunSchema) });
type Run = z.infer<typeof RunSchema>;

/**
 * Save the current Macro Shield inputs as a named scenario (the server reruns the simulation
 * and stores its result), and reload any saved scenario into the sliders.
 */
export function MacroScenarioPanel({
  params,
  onLoad,
}: {
  params: MacroStressRequest;
  onLoad: (params: MacroStressRequest) => void;
}) {
  const labelId = useId();
  const { user } = useBlackstartRbac();
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/macro-runs", { cache: "no-store" });
      if (res.ok) {
        const parsed = ListSchema.safeParse(await res.json());
        if (parsed.success) {
          setRuns(parsed.data.runs);
        }
      }
    } catch {
      // Keep the previous list.
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const canSave = user !== null && user.emailVerified && hasCapability(user, "macro.save");

  async function save(): Promise<void> {
    const trimmed = label.trim();
    if (trimmed.length === 0) {
      setMessage({ tone: "error", text: "Give the scenario a name first." });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/v1/macro-runs", {
        method: "POST",
        headers: getCsrfHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ label: trimmed, params }),
      });
      if (res.ok) {
        setLabel("");
        setMessage({ tone: "ok", text: `Saved "${trimmed}".` });
        await load();
      } else {
        const body: unknown = await res.json().catch(() => null);
        setMessage({
          tone: "error",
          text:
            typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
              ? body.error
              : "Could not save the scenario.",
        });
      }
    } finally {
      setBusy(false);
    }
  }

  const alertTone = (status: string) =>
    status === "RED ALERT" ? "text-bleed" : status === "YELLOW ALERT" ? "text-warn" : "text-pass";

  return (
    <div className="border border-[rgba(160,180,210,0.14)] bg-surface/90 p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="flex items-center gap-2 font-display text-2xl font-medium text-text-primary">
            <History className="h-5 w-5 text-accent" aria-hidden="true" />
            Saved Scenarios
          </h2>
          <p className="mt-1 text-xs text-text-muted">
            Saving reruns the simulation on the server and stores the inputs and P10 / P50 / P90 results, so
            the board can revisit exactly what was modelled.
          </p>
        </div>
        {canSave ? (
          <form
            className="flex w-full max-w-md gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <label htmlFor={labelId} className="visually-hidden">
              Scenario name
            </label>
            <input
              id={labelId}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={80}
              placeholder="e.g. El Niño + 5 GW Pax Silica"
              className="min-w-0 flex-1 border border-[rgba(160,180,210,0.22)] bg-page px-3 py-2 text-sm text-text-primary placeholder:text-text-muted/70"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex shrink-0 items-center gap-1.5 border border-accent/50 bg-accent/10 px-3.5 py-2 text-xs font-semibold text-accent hover:bg-accent/20 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              {busy ? "Saving…" : "Save current scenario"}
            </button>
          </form>
        ) : (
          <span className="text-xs text-text-muted">The read-only compliance role can view but not save scenarios.</span>
        )}
      </div>

      {message !== null && (
        <p role="status" className={`mt-3 text-xs ${message.tone === "ok" ? "text-pass" : "text-bleed"}`}>
          {message.text}
        </p>
      )}

      <div className="table-region mt-4">
        {runs === null ? (
          <p className="text-xs text-text-muted">Loading saved scenarios…</p>
        ) : runs.length === 0 ? (
          <p className="text-xs text-text-muted">No saved scenarios yet.</p>
        ) : (
          <table className="responsive-grid-table w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[rgba(160,180,210,0.18)] text-text-muted">
                <th className="py-2 pr-4">SCENARIO</th>
                <th className="py-2 pr-4">INPUTS</th>
                <th className="py-2 pr-4">P50 CAPEX CEILING</th>
                <th className="py-2 pr-4">P10 / P90</th>
                <th className="py-2 pr-4">GRID</th>
                <th className="py-2 pr-4">SAVED</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {runs.map((run) => (
                <tr key={run.id} className="border-b border-[rgba(160,180,210,0.1)] text-text-primary">
                  <th scope="row" className="py-2.5 pr-4 font-semibold text-accent">
                    {run.label}
                  </th>
                  <td data-label="Inputs" className="tabular-nums-mono py-2.5 pr-4 text-text-muted">
                    fuel +{run.params.fuel_shock_pct}% · Pax {run.params.pax_silica_grid_tap_pct}% of{" "}
                    {run.params.pax_silica_peak_demand_mw.toLocaleString()} MW · hydro −{run.params.el_nino_hydro_derating_pct}% ·
                    PSA {run.params.psa_hedging_coverage_pct}%
                  </td>
                  <td data-label="P50" className="tabular-nums-mono py-2.5 pr-4 font-semibold">
                    {formatPHPCompact(run.capexP50Php)}
                  </td>
                  <td data-label="P10 / P90" className="tabular-nums-mono py-2.5 pr-4">
                    {formatPHPCompact(run.capexP10Php)} / {formatPHPCompact(run.capexP90Php)}
                  </td>
                  <td data-label="Grid" className={`py-2.5 pr-4 ${alertTone(run.gridAlertStatus)}`}>
                    {run.gridAlertStatus}
                  </td>
                  <td data-label="Saved" className="py-2.5 pr-4 text-text-muted">
                    <span className="tabular-nums-mono">{formatManilaTimestamp(new Date(run.createdAt))}</span>
                    <br />
                    by {run.createdByName}
                  </td>
                  <td className="py-2.5">
                    <button
                      type="button"
                      onClick={() => onLoad(run.params)}
                      className="border border-[rgba(160,180,210,0.22)] px-3 py-1.5 text-xs text-text-primary hover:border-accent hover:text-accent"
                    >
                      Load
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
