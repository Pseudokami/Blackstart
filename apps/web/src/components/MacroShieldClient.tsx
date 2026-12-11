"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { AlertTriangle, CheckCircle2, ShieldAlert, Sliders } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { MacroScenarioPanel } from "@/components/MacroScenarioPanel";
import { getCsrfHeaders } from "@/lib/csrf-client";
import { runDeterministicMacroStress } from "@/lib/domain-engines";
import { formatPHPCompact } from "@/lib/ph-format";
import { MacroStressResponseSchema, type MacroStressResponse } from "@/lib/schemas";

const INITIAL_PARAMS = {
  fuel_shock_pct: 18,
  pax_silica_grid_tap_pct: 35,
  pax_silica_peak_demand_mw: 3000,
  el_nino_hydro_derating_pct: 15,
  psa_hedging_coverage_pct: 75,
  iterations: 1000,
  seed: 42,
};

const emptySubscribe = () => () => {};

export function MacroShieldClient() {
  const headingId = useId();
  const modalTitleId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const [fuelShockPct, setFuelShockPct] = useState(INITIAL_PARAMS.fuel_shock_pct);
  const [paxSilicaTapPct, setPaxSilicaTapPct] = useState(INITIAL_PARAMS.pax_silica_grid_tap_pct);
  const [paxSilicaPeakMw, setPaxSilicaPeakMw] = useState(INITIAL_PARAMS.pax_silica_peak_demand_mw);
  const [hydroDeratePct, setHydroDeratePct] = useState(INITIAL_PARAMS.el_nino_hydro_derating_pct);
  const [psaHedgingPct, setPsaHedgingPct] = useState(INITIAL_PARAMS.psa_hedging_coverage_pct);
  const isMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<MacroStressResponse>(() =>
    runDeterministicMacroStress(INITIAL_PARAMS),
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch("/api/v1/simulate/macro-stress", {
          method: "POST",
          headers: getCsrfHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({
            fuel_shock_pct: fuelShockPct,
            pax_silica_grid_tap_pct: paxSilicaTapPct,
            pax_silica_peak_demand_mw: paxSilicaPeakMw,
            el_nino_hydro_derating_pct: hydroDeratePct,
            psa_hedging_coverage_pct: psaHedgingPct,
            iterations: 1000,
            seed: 42,
          }),
          signal: controller.signal,
        });
        if (res.ok) {
          const json: unknown = await res.json();
          const parsed = MacroStressResponseSchema.safeParse(json);
          if (parsed.success) {
            setResult(parsed.data);
          }
        }
      } catch {
        // Keep responsive deterministic fallback state if aborted or offline
        setResult(
          runDeterministicMacroStress({
            fuel_shock_pct: fuelShockPct,
            pax_silica_grid_tap_pct: paxSilicaTapPct,
            pax_silica_peak_demand_mw: paxSilicaPeakMw,
            el_nino_hydro_derating_pct: hydroDeratePct,
            psa_hedging_coverage_pct: psaHedgingPct,
            iterations: 1000,
            seed: 42,
          }),
        );
      } finally {
        setLoading(false);
      }
    }, 90);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [fuelShockPct, paxSilicaTapPct, paxSilicaPeakMw, hydroDeratePct, psaHedgingPct]);

  const alertStyles =
    result.grid_alert_status === "RED ALERT"
      ? "border-bleed/50 bg-bleed/12 text-bleed"
      : result.grid_alert_status === "YELLOW ALERT"
        ? "border-warn/50 bg-warn/12 text-warn"
        : "border-pass/45 bg-pass/10 text-pass";

  return (
    <section aria-labelledby={headingId} data-reveal-group="" className="space-y-6">
      <div className="module-header flex flex-col items-center gap-5 border-b border-[rgba(160,180,210,0.14)] pb-9 text-center">
        <div className="mx-auto max-w-3xl">
          <span className="text-xs tracking-[0.06em] text-accent">
            MODULE B · EXECUTIVE MACRO &amp; PAX SILICA STRESS SANDBOX
          </span>
          <h1 id={headingId} className="mt-3 font-display text-4xl font-medium leading-tight text-text-primary">
            CEO Macro Shield &amp; Safe Provincial CAPEX Ceiling
          </h1>
          <p className="mt-1 text-sm text-text-muted">
            Balances rural EC turnaround tranches against core DU liquidity under LNG/coal shocks
            and the New Clark City Pax Silica mega-load draw (3–5 GW scenarios).
          </p>
        </div>

        <div className="flex items-center justify-center gap-2">
          <span className="tabular-nums-mono border border-[rgba(160,180,210,0.18)] bg-surface px-3 py-1.5 text-xs text-text-muted">
            {loading ? "SIMULATING..." : `${result.iterations.toLocaleString()} MONTE CARLO PATHS`}
          </span>
          <span className="tabular-nums-mono border border-steel/40 bg-steel/15 px-3 py-1.5 text-xs text-steel">
            {result.engine_source ?? "fastapi-monte-carlo"}
          </span>
        </div>
      </div>

      {/* Grid Status Banner + ILP Modal Trigger */}
      <div
        role="status"
        aria-live="polite"
        className={`flex flex-col justify-between gap-4  border p-4 sm:flex-row sm:items-center ${alertStyles}`}
      >
        <div className="flex items-start gap-3">
          {result.grid_alert_status === "NORMAL" ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          ) : (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          )}
          <div>
            <div className="text-xs font-semibold">
              LUZON GRID STATUS: {result.grid_alert_status}
            </div>
            <p className="mt-0.5 text-sm text-text-primary">
              Projected peak-season reserve margin:{" "}
              <strong className="tabular-nums-mono">
                {result.projected_reserve_margin_mw.toFixed(1)} MW
              </strong>{" "}
              · Pax Silica Grid Tap:{" "}
              <strong className="tabular-nums-mono">{result.pax_silica_draw_mw} MW</strong> · Peak
              WESM:{" "}
              <strong className="tabular-nums-mono">
                ₱{result.wesm_projected_php_kwh.toFixed(2)}/kWh
              </strong>
            </p>
          </div>
        </div>

        {result.grid_alert_status !== "NORMAL" && (
          <button
            type="button"
            onClick={() => dialogRef.current?.showModal()}
            className="shrink-0 border border-current bg-page/70 px-4 py-2 text-xs font-semibold text-text-primary hover:bg-page"
          >
            Open ILP Dispatch Advisory ({result.ilp_dispatch_advisory_mw} MW)
          </button>
        )}
      </div>

      {/* Sliders + Safe CAPEX KPI */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-5 border border-[rgba(160,180,210,0.14)] bg-surface/90 p-5 lg:col-span-5">
          <div className="flex items-center gap-2 border-b border-[rgba(160,180,210,0.12)] pb-3">
            <Sliders className="h-4 w-4 text-accent" aria-hidden="true" />
            <h2 className="font-display text-xl font-semibold text-text-primary">Macro Stress Parameters</h2>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs">
                <label htmlFor="slider-fuel" className="font-medium text-text-primary">
                  Global LNG / Coal Fuel Shock (%)
                </label>
                <span className="tabular-nums-mono text-accent">
                  {fuelShockPct > 0 ? `+${fuelShockPct}%` : `${fuelShockPct}%`}
                </span>
              </div>
              <input
                id="slider-fuel"
                type="range"
                min={-10}
                max={80}
                step={1}
                value={fuelShockPct}
                onChange={(e) => setFuelShockPct(Number(e.target.value))}
                className="mt-2 w-full accent-[#FACC15]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs">
                <label htmlFor="slider-pax" className="font-medium text-text-primary">
                  Pax Silica (New Clark City) Luzon Grid Tap (%)
                </label>
                <span className="tabular-nums-mono text-warn">
                  {paxSilicaTapPct}% ({Math.round((paxSilicaPeakMw * paxSilicaTapPct) / 100)} MW)
                </span>
              </div>
              <input
                id="slider-pax"
                type="range"
                min={0}
                max={100}
                step={5}
                value={paxSilicaTapPct}
                onChange={(e) => setPaxSilicaTapPct(Number(e.target.value))}
                className="mt-2 w-full accent-[#FACC15]"
              />
              <p className="mt-1 text-xs text-text-muted">
                0% = 100% on-site BCDA dedicated generation · 100% = full{" "}
                {paxSilicaPeakMw.toLocaleString("en-PH")} MW Luzon draw.
              </p>
              <fieldset className="mt-2.5">
                <legend className="text-xs text-text-muted">Pax Silica peak demand scenario</legend>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {[
                    { mw: 3000, label: "3,000 MW · product spec" },
                    { mw: 5000, label: "5,000 MW · high estimate (GTM memo)" },
                  ].map((option) => (
                    <button
                      key={option.mw}
                      type="button"
                      aria-pressed={paxSilicaPeakMw === option.mw}
                      onClick={() => setPaxSilicaPeakMw(option.mw)}
                      className={
                        paxSilicaPeakMw === option.mw
                          ? " border border-warn/60 bg-warn/15 px-2.5 py-1 text-xs text-warn"
                          : " border border-[rgba(160,180,210,0.2)] bg-page px-2.5 py-1 text-xs text-text-muted hover:text-text-primary"
                      }
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </fieldset>
            </div>

            <div>
              <div className="flex justify-between text-xs">
                <label htmlFor="slider-hydro" className="font-medium text-text-primary">
                  El Niño Hydro Derating (%)
                </label>
                <span className="tabular-nums-mono text-accent">{hydroDeratePct}%</span>
              </div>
              <input
                id="slider-hydro"
                type="range"
                min={0}
                max={45}
                step={1}
                value={hydroDeratePct}
                onChange={(e) => setHydroDeratePct(Number(e.target.value))}
                className="mt-2 w-full accent-[#FACC15]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs">
                <label htmlFor="slider-psa" className="font-medium text-text-primary">
                  Core PSA Hedging Coverage (%)
                </label>
                <span className="tabular-nums-mono text-pass">{psaHedgingPct}%</span>
              </div>
              <input
                id="slider-psa"
                type="range"
                min={40}
                max={95}
                step={1}
                value={psaHedgingPct}
                onChange={(e) => setPsaHedgingPct(Number(e.target.value))}
                className="mt-2 w-full accent-[#FACC15]"
              />
            </div>
          </div>
        </div>

        {/* CAPEX KPI + Monte Carlo Fan Chart */}
        <div className="space-y-5 lg:col-span-7">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="border border-accent/40 bg-surface/90 p-4 sm:col-span-2">
              <div className="text-xs tracking-[0.06em] text-accent">
                SAFE PROVINCIAL CAPEX CEILING (P50)
              </div>
              <div className="tabular-nums-mono mt-2 text-3xl font-bold text-text-primary">
                {formatPHPCompact(result.safe_capex_ceiling_php)}
              </div>
              <div className="tabular-nums-mono mt-2 flex flex-wrap gap-4 text-xs text-text-muted">
                <span>P10 Stress: {formatPHPCompact(result.capex_p10_php)}</span>
                <span>P50 Median: {formatPHPCompact(result.capex_p50_php)}</span>
                <span>P90 Upside: {formatPHPCompact(result.capex_p90_php)}</span>
              </div>
            </div>

            <div className="border border-[rgba(160,180,210,0.14)] bg-surface/90 p-4">
              <div className="text-xs text-text-muted">ILP DISPATCH STANDBY</div>
              <div className="tabular-nums-mono mt-2 text-2xl font-bold text-warn">
                {result.ilp_dispatch_advisory_mw} MW
              </div>
              <p className="mt-1 text-xs text-text-muted">
                Advisory commercial/industrial curtailment buffer.
              </p>
            </div>
          </div>

          <div className="border border-[rgba(160,180,210,0.14)] bg-surface/90 p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="font-display text-xl font-semibold text-text-primary">
                  12-Month Monte Carlo Liquidity Reserve Fan Chart (₱ Billions)
                </h2>
                <p className="text-xs text-text-muted">
                  P10 / P50 / P90 DU working-capital reserve trajectories (Asia/Manila horizon).
                </p>
              </div>
              <ShieldAlert className="h-4 w-4 text-steel" aria-hidden="true" />
            </div>

            <div className="h-72 w-full">
              {isMounted ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={result.fan_series}
                    margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid stroke="rgba(160,180,210,0.12)" strokeDasharray="3 3" />
                    <XAxis
                      dataKey="month_label"
                      stroke="#A8B3C7"
                      tick={{ fontSize: 11, fill: "#A8B3C7" }}
                    />
                    <YAxis
                      stroke="#A8B3C7"
                      tick={{ fontSize: 11, fill: "#A8B3C7" }}
                      unit="B"
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#1A2438",
                        borderColor: "rgba(160,180,210,0.25)",
                        color: "#F1F5F9",
                        fontSize: "12px",
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="p90_liquidity_php_b"
                      stroke="#38BDF8"
                      fill="rgba(56, 189, 248, 0.16)"
                      name="P90 Reserve (₱B)"
                    />
                    <Area
                      type="monotone"
                      dataKey="p10_liquidity_php_b"
                      stroke="#FB923C"
                      fill="rgba(251, 146, 60, 0.14)"
                      name="P10 Stress (₱B)"
                    />
                    <Line
                      type="monotone"
                      dataKey="p50_liquidity_php_b"
                      stroke="#FACC15"
                      strokeWidth={2.5}
                      dot={false}
                      name="P50 Median (₱B)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-text-muted">
                  Initializing Monte Carlo Fan Chart...
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <MacroScenarioPanel
        params={{
          fuel_shock_pct: fuelShockPct,
          pax_silica_grid_tap_pct: paxSilicaTapPct,
          pax_silica_peak_demand_mw: paxSilicaPeakMw,
          el_nino_hydro_derating_pct: hydroDeratePct,
          psa_hedging_coverage_pct: psaHedgingPct,
          iterations: 1000,
          seed: 42,
        }}
        onLoad={(p) => {
          setFuelShockPct(p.fuel_shock_pct);
          setPaxSilicaTapPct(p.pax_silica_grid_tap_pct);
          setPaxSilicaPeakMw(p.pax_silica_peak_demand_mw);
          setHydroDeratePct(p.el_nino_hydro_derating_pct);
          setPsaHedgingPct(p.psa_hedging_coverage_pct);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
      />

      {/* Native <dialog> ILP Dispatch Advisory Modal (modern-web-guidance dialog) */}
      <dialog
        ref={dialogRef}
        aria-labelledby={modalTitleId}
        className="m-auto w-full max-w-lg border border-[rgba(160,180,210,0.24)] bg-surface p-6 text-text-primary"
      >
        <h1 id={modalTitleId} className="font-display text-2xl font-medium text-warn">
          NGCP / DU Interruptible Load Program (ILP) Dispatch Advisory
        </h1>
        <p className="mt-2 text-sm text-text-muted">
          Read-only advisory triggered because projected Luzon reserve margin dropped to{" "}
          <strong className="tabular-nums-mono text-text-primary">
            {result.projected_reserve_margin_mw.toFixed(1)} MW
          </strong>{" "}
          under {paxSilicaTapPct}% Pax Silica grid draw.
        </p>

        <dl className="mt-4 space-y-2 border border-[rgba(160,180,210,0.14)] bg-page p-4 text-xs">
          <div className="flex justify-between">
            <dt className="text-text-muted">Recommended ILP De-Loading</dt>
            <dd className="tabular-nums-mono font-semibold text-warn">
              {result.ilp_dispatch_advisory_mw} MW
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-text-muted">Projected Peak WESM Clearing</dt>
            <dd className="tabular-nums-mono font-semibold text-accent">
              ₱{result.wesm_projected_php_kwh.toFixed(2)} / kWh
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-text-muted">OT Control Posture</dt>
            <dd className="text-pass">
              ADVISORY ONLY (NO BREAKER WRITE PATH)
            </dd>
          </div>
        </dl>

        <form method="dialog" className="mt-5 flex justify-end">
          <button
            type="submit"
            value="close"
            autoFocus
            className="border border-accent bg-transparent uppercase tracking-[0.06em] px-4 py-2 text-xs font-semibold text-accent hover:bg-accent hover:text-page"
          >
            Acknowledge Advisory
          </button>
        </form>
      </dialog>
    </section>
  );
}
