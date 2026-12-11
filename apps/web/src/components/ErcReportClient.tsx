"use client";

import { useEffect, useId, useState } from "react";
import { FileText, Printer } from "lucide-react";
import { disaggregateFeedersFallback, evaluateTrancheGate } from "@/lib/domain-engines";
import {
  DEFAULT_ORGANIZATION_ID,
  formatManilaTimestamp,
  formatPHP,
  formatPHPCompact,
  MERALCO_BENCHMARK_DSL_PCT,
} from "@/lib/ph-format";
import { JV_CAPITAL_TRANCHES, PARTNER_ECS, PORTFOLIO_FEEDERS_45 } from "@/lib/ph-grid-data";
import { useBlackstartRbac } from "@/lib/rbac";

const PORTFOLIO_CONFIDENCE_PCT = 95.4;
const CONTRACTED_TARGET_DSL_PCT = 12.5;

interface EcSegregationRow {
  ecCode: string;
  ecName: string;
  ercCluster: string;
  ercCapPct: number;
  feederCount: number;
  purchasedKwh: number;
  totalDslPct: number;
  technicalPct: number;
  nonTechnicalPct: number;
  excessPct: number;
  monthlyBleedPhp: number;
  dataConfidenceScore: number;
  anomalousFeeders: number;
}

function buildSegregation(): { rows: EcSegregationRow[]; topFeeders: ReturnType<typeof topBleeders> } {
  const analysis = disaggregateFeedersFallback(
    DEFAULT_ORGANIZATION_ID,
    PORTFOLIO_FEEDERS_45,
    PORTFOLIO_CONFIDENCE_PCT,
    CONTRACTED_TARGET_DSL_PCT,
    0,
  );
  const purchasedByFeeder = new Map(
    PORTFOLIO_FEEDERS_45.map((f) => [f.feeder_code, f.energy_purchased_kwh]),
  );

  const rows = PARTNER_ECS.map((ec): EcSegregationRow => {
    const feeders = analysis.feeders.filter((f) => f.ec_code === ec.ecCode);
    const purchasedKwh = feeders.reduce((acc, f) => acc + (purchasedByFeeder.get(f.feeder_code) ?? 0), 0);
    // Energy-weighted averages so large feeders count proportionally.
    const weighted = (pick: (f: (typeof feeders)[number]) => number): number =>
      purchasedKwh > 0
        ? feeders.reduce(
            (acc, f) => acc + pick(f) * (purchasedByFeeder.get(f.feeder_code) ?? 0),
            0,
          ) / purchasedKwh
        : 0;
    const totalDslPct = weighted((f) => f.total_dsl_pct);
    return {
      ecCode: ec.ecCode,
      ecName: ec.ecName,
      ercCluster: ec.ercCluster,
      ercCapPct: ec.ercCapPct,
      feederCount: feeders.length,
      purchasedKwh,
      totalDslPct,
      technicalPct: weighted((f) => f.technical_loss_pct),
      nonTechnicalPct: weighted((f) => f.non_technical_loss_pct),
      excessPct: Math.max(0, totalDslPct - ec.ercCapPct),
      monthlyBleedPhp: feeders.reduce((acc, f) => acc + f.monthly_unrecovered_bleed_php, 0),
      dataConfidenceScore: ec.dataConfidenceScore,
      anomalousFeeders: feeders.filter((f) => f.is_anomalous).length,
    };
  });

  return { rows, topFeeders: topBleeders(analysis.feeders) };
}

function topBleeders(
  feeders: ReturnType<typeof disaggregateFeedersFallback>["feeders"],
): ReturnType<typeof disaggregateFeedersFallback>["feeders"] {
  return [...feeders]
    .sort((a, b) => b.monthly_unrecovered_bleed_php - a.monthly_unrecovered_bleed_php)
    .slice(0, 10);
}

const SIGN_OFF_ROLES = [
  { title: "Prepared by", role: "Field Auditor / Data Steward" },
  { title: "Reviewed by", role: "EC General Manager" },
  { title: "Approved by", role: "CEO Portfolio Sponsor (Distribution Utility)" },
  { title: "Noted by", role: "ERC Compliance Officer (Read-Only)" },
] as const;

export function ErcReportClient() {
  const headingId = useId();
  const { user } = useBlackstartRbac();
  const [generatedAt, setGeneratedAt] = useState<string>("");

  useEffect(() => {
    // Set on the client only, so server and client render the same markup.
    const timer = window.setTimeout(() => setGeneratedAt(formatManilaTimestamp(new Date())), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const { rows, topFeeders } = buildSegregation();
  const portfolioPurchased = rows.reduce((acc, r) => acc + r.purchasedKwh, 0);
  const portfolioMonthlyBleed = rows.reduce((acc, r) => acc + r.monthlyBleedPhp, 0);
  const portfolioDsl =
    portfolioPurchased > 0
      ? rows.reduce((acc, r) => acc + r.totalDslPct * r.purchasedKwh, 0) / portfolioPurchased
      : 0;

  const tranches = JV_CAPITAL_TRANCHES.map((t) => ({
    ...t,
    gate: evaluateTrancheGate(t.dataConfidenceScore, t.rolling3MoDslPct, t.targetDslPct, t.minConfidenceScore, {
      collectionEfficiencyPct: t.collectionEfficiencyPct,
      minCollectionEfficiencyPct: t.minCollectionEfficiencyPct,
    }),
  }));
  const lockedAllocation = tranches
    .filter((t) => t.gate.status === "GATE_LOCKED")
    .reduce((acc, t) => acc + t.allocatedPhp, 0);

  const cell = "border border-[rgba(200,192,176,0.18)] px-2.5 py-2 print:border-gray-400";
  const head = `${cell} bg-surface-elevated font-mono text-[11px] text-text-muted print:bg-gray-100`;

  return (
    <article aria-labelledby={headingId} className="erc-report space-y-7">
      <div className="module-header flex flex-col justify-between gap-4 border-b border-[rgba(200,192,176,0.14)] pb-6 sm:flex-row sm:items-end">
        <div>
          <span className="font-mono text-xs text-accent print:text-black">
            MODULE E · ERC COMPLIANCE FILING
          </span>
          <h1 id={headingId} className="mt-3 font-display text-4xl font-medium leading-tight text-text-primary">
            Distribution System Loss Segregation Report
          </h1>
          <p className="mt-1 text-sm text-text-muted">
            Technical vs non-technical loss segregation, above-cap unrecovered cost, and capital tranche
            gate status for the partner electric cooperative portfolio.
          </p>
          <dl className="mt-3 grid gap-x-6 gap-y-1 font-mono text-[11px] text-text-muted sm:grid-cols-2">
            <div>
              <dt className="inline">Prepared for: </dt>
              <dd className="inline text-text-primary">
                {user?.organizationName ?? "Distribution Utility Portfolio Sponsor"}
              </dd>
            </div>
            <div>
              <dt className="inline">Generated: </dt>
              <dd className="inline text-text-primary">{generatedAt || "—"}</dd>
            </div>
            <div>
              <dt className="inline">Billing basis: </dt>
              <dd className="inline text-text-primary">Monthly feeder energy input vs billed kWh</dd>
            </div>
            <div>
              <dt className="inline">Posture: </dt>
              <dd className="inline text-text-primary">Read-only, air-gapped from OT</dd>
            </div>
          </dl>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 self-start border border-accent/45 bg-accent/15 px-3.5 py-2 font-mono text-xs font-semibold text-accent hover:bg-accent/25 sm:self-end print:hidden"
        >
          <Printer className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Save as PDF / Print</span>
        </button>
      </div>

      <p className="border border-warn/40 bg-warn/10 px-4 py-2.5 text-xs text-warn print:border-gray-500 print:bg-transparent print:text-black">
        Synthetic demonstration dataset. Cooperative names are used for illustration only; every
        figure below is generated and does not describe any cooperative&apos;s actual performance.
      </p>

      <section aria-label="Portfolio summary" className="grid gap-3 sm:grid-cols-4">
        {[
          { label: "PORTFOLIO DSL (ENERGY-WEIGHTED)", value: `${portfolioDsl.toFixed(2)}%` },
          { label: "MERALCO BENCHMARK", value: `${MERALCO_BENCHMARK_DSL_PCT}%` },
          { label: "ABOVE-CAP COST / MONTH", value: formatPHPCompact(portfolioMonthlyBleed) },
          { label: "ABOVE-CAP COST / YEAR", value: formatPHPCompact(portfolioMonthlyBleed * 12) },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="border border-[rgba(200,192,176,0.14)] bg-surface/90 p-3.5 print:border-gray-400 print:bg-transparent"
          >
            <div className="font-mono text-[10px] text-text-muted">{kpi.label}</div>
            <div className="tabular-nums-mono mt-1 text-lg font-bold text-text-primary">{kpi.value}</div>
          </div>
        ))}
      </section>

      <section aria-labelledby={`${headingId}-seg`} className="space-y-2">
        <h2 id={`${headingId}-seg`} className="text-[11px] font-medium uppercase tracking-[0.16em] text-text-primary">
          1. Loss segregation by electric cooperative
        </h2>
        <div className="table-region overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs text-text-primary">
            <thead>
              <tr>
                <th className={head}>EC</th>
                <th className={head}>ERC CLUSTER / CAP</th>
                <th className={head}>FEEDERS</th>
                <th className={head}>ENERGY INPUT (kWh/mo)</th>
                <th className={head}>TOTAL DSL</th>
                <th className={head}>TECHNICAL</th>
                <th className={head}>NON-TECHNICAL</th>
                <th className={head}>ABOVE CAP</th>
                <th className={head}>UNRECOVERED (PHP/mo)</th>
                <th className={head}>DATA CONFIDENCE</th>
              </tr>
            </thead>
            <tbody className="tabular-nums-mono">
              {rows.map((r) => (
                <tr key={r.ecCode}>
                  <th scope="row" className={`${cell} font-semibold`}>
                    {r.ecCode}
                    <div className="font-sans text-[10px] font-normal text-text-muted">{r.ecName}</div>
                  </th>
                  <td className={cell}>
                    {r.ercCluster} / {r.ercCapPct.toFixed(2)}%
                  </td>
                  <td className={cell}>{r.feederCount}</td>
                  <td className={cell}>{Math.round(r.purchasedKwh).toLocaleString("en-PH")}</td>
                  <td className={cell}>{r.totalDslPct.toFixed(2)}%</td>
                  <td className={cell}>{r.technicalPct.toFixed(2)}%</td>
                  <td className={cell}>{r.nonTechnicalPct.toFixed(2)}%</td>
                  <td className={`${cell} whitespace-nowrap ${r.excessPct > 0 ? "text-bleed print:text-black print:font-bold" : ""}`}>
                    {r.excessPct.toFixed(2)} pp
                  </td>
                  <td className={cell}>{formatPHP(r.monthlyBleedPhp)}</td>
                  <td className={`${cell} ${r.dataConfidenceScore < 95 ? "text-warn print:text-black print:font-bold" : ""}`}>
                    {r.dataConfidenceScore.toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-text-muted">
          Unrecovered cost = max(0, DSL − ERC cap) × energy input × blended generation &amp; transmission
          cost. Losses above the cap cannot be passed on to consumers.
        </p>
      </section>

      <section aria-labelledby={`${headingId}-top`} className="space-y-2 print:break-inside-avoid">
        <h2 id={`${headingId}-top`} className="text-[11px] font-medium uppercase tracking-[0.16em] text-text-primary">
          2. Top 10 feeders by unrecovered cost (priority CAPEX targets)
        </h2>
        <div className="table-region overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs text-text-primary">
            <thead>
              <tr>
                <th className={head}>#</th>
                <th className={head}>FEEDER</th>
                <th className={head}>TOTAL DSL</th>
                <th className={head}>TECH / NON-TECH</th>
                <th className={head}>DOMINANT DRIVER</th>
                <th className={head}>UNRECOVERED (PHP/mo)</th>
              </tr>
            </thead>
            <tbody className="tabular-nums-mono">
              {topFeeders.map((f, idx) => (
                <tr key={f.feeder_code}>
                  <td className={cell}>{idx + 1}</td>
                  <th scope="row" className={`${cell} font-semibold`}>
                    {f.feeder_code}
                  </th>
                  <td className={cell}>{f.total_dsl_pct.toFixed(2)}%</td>
                  <td className={cell}>
                    {f.technical_loss_pct.toFixed(2)}% / {f.non_technical_loss_pct.toFixed(2)}%
                  </td>
                  <td className={cell}>{f.dominant_driver.replaceAll("_", " ")}</td>
                  <td className={cell}>{formatPHP(f.monthly_unrecovered_bleed_php)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby={`${headingId}-gates`} className="space-y-2 print:break-inside-avoid">
        <h2 id={`${headingId}-gates`} className="text-[11px] font-medium uppercase tracking-[0.16em] text-text-primary">
          3. Capital tranche gate status
        </h2>
        <div className="table-region overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs text-text-primary">
            <thead>
              <tr>
                <th className={head}>EC</th>
                <th className={head}>MILESTONE</th>
                <th className={head}>ALLOCATION</th>
                <th className={head}>DSL / TARGET</th>
                <th className={head}>CONFIDENCE</th>
                <th className={head}>COLLECTION</th>
                <th className={head}>GATE</th>
              </tr>
            </thead>
            <tbody className="tabular-nums-mono">
              {tranches.map((t) => (
                <tr key={t.id}>
                  <th scope="row" className={`${cell} font-semibold`}>
                    {t.ecCode}
                  </th>
                  <td className={`${cell} font-sans`}>{t.milestoneName}</td>
                  <td className={cell}>{formatPHPCompact(t.allocatedPhp)}</td>
                  <td className={cell}>
                    {t.rolling3MoDslPct.toFixed(2)}% / {t.targetDslPct.toFixed(2)}%
                  </td>
                  <td className={cell}>{t.dataConfidenceScore.toFixed(1)}%</td>
                  <td className={cell}>{t.collectionEfficiencyPct.toFixed(1)}%</td>
                  <td
                    className={`${cell} font-semibold ${t.gate.status === "RELEASED" ? "text-pass" : "text-warn"} print:text-black`}
                  >
                    {t.gate.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-text-muted">
          {formatPHP(lockedAllocation)} of tranche capital is held behind gate locks pending verified
          loss reduction, data confidence ≥ 95% and collection efficiency ≥ 95%.
        </p>
      </section>

      <section aria-labelledby={`${headingId}-privacy`} className="space-y-1.5 text-xs text-text-muted print:break-inside-avoid">
        <h2 id={`${headingId}-privacy`} className="text-[11px] font-medium uppercase tracking-[0.16em] text-text-primary">
          4. Data privacy and method
        </h2>
        <p>
          Consumer account numbers are hashed with SHA-256 and a server-side tenant salt before storage or
          analysis, in line with Republic Act No. 10173 (Data Privacy Act of 2012). This report contains
          no consumer-level personal information.
        </p>
        <p>
          Technical loss is estimated from transformer loading, voltage sag and power-factor penalties;
          the remainder of total DSL is attributed to non-technical loss. When the analytics service is
          online, feeders are additionally scored with an Isolation Forest anomaly model.
        </p>
      </section>

      <section aria-labelledby={`${headingId}-sign`} className="print:break-inside-avoid">
        <h2 id={`${headingId}-sign`} className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.16em] text-text-primary">
          <FileText className="h-4 w-4 text-accent print:hidden" aria-hidden="true" />
          5. Executive sign-off
        </h2>
        <div className="mt-4 grid gap-8 sm:grid-cols-2">
          {SIGN_OFF_ROLES.map((s) => (
            <div key={s.title}>
              <div className="font-mono text-[11px] text-text-muted">{s.title}</div>
              <div className="mt-10 border-b border-text-muted print:border-black" />
              <div className="mt-1.5 flex justify-between text-[11px] text-text-muted">
                <span>{s.role}</span>
                <span>Date: ____________</span>
              </div>
            </div>
          ))}
        </div>
      </section>
    </article>
  );
}
