"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { Download, FileText, Lock, ShieldCheck } from "lucide-react";
import { evaluateTrancheGate } from "@/lib/domain-engines";
import { formatManilaTimestamp, formatPHP, formatPHPCompact } from "@/lib/ph-format";
import { JV_CAPITAL_TRANCHES } from "@/lib/ph-grid-data";

export function TrancheGovernanceClient() {
  const headingId = useId();
  const tableCaptionId = useId();

  const [softwareCapexOutlayPhp, setSoftwareCapexOutlayPhp] = useState(145_000_000);
  const [simulatedConfidenceOverride, setSimulatedConfidenceOverride] = useState<number | null>(
    null,
  );
  const [simulatedCollectionOverride, setSimulatedCollectionOverride] = useState<number | null>(
    null,
  );

  const evaluatedRows = JV_CAPITAL_TRANCHES.map((tranche) => {
    const effectiveConfidence =
      simulatedConfidenceOverride !== null
        ? simulatedConfidenceOverride
        : tranche.dataConfidenceScore;
    const effectiveCollection =
      simulatedCollectionOverride !== null
        ? simulatedCollectionOverride
        : tranche.collectionEfficiencyPct;
    const gate = evaluateTrancheGate(
      effectiveConfidence,
      tranche.rolling3MoDslPct,
      tranche.targetDslPct,
      tranche.minConfidenceScore,
      {
        collectionEfficiencyPct: effectiveCollection,
        minCollectionEfficiencyPct: tranche.minCollectionEfficiencyPct,
      },
    );
    return {
      ...tranche,
      effectiveConfidence,
      effectiveCollection,
      gate,
    };
  });

  const totalAnnualRecoveredPhp = evaluatedRows.reduce(
    (acc, item) => acc + item.annualRecoverablePhp,
    0,
  );
  const netFirstYearGainPhp = totalAnnualRecoveredPhp - softwareCapexOutlayPhp;
  const roiMultiple =
    softwareCapexOutlayPhp > 0 ? totalAnnualRecoveredPhp / softwareCapexOutlayPhp : 0;

  function handleExportErcReport(): void {
    const report = {
      generatedAtManila: formatManilaTimestamp(new Date()),
      posture: "read-only-air-gapped",
      complianceStandard: "ERC Distribution System Loss Segregation & RA 10173",
      tranches: evaluatedRows.map((row) => ({
        ecCode: row.ecCode,
        milestone: row.milestoneName,
        allocatedPhp: row.allocatedPhp,
        targetDslPct: row.targetDslPct,
        rolling3MoDslPct: row.rolling3MoDslPct,
        dataConfidenceScore: row.effectiveConfidence,
        collectionEfficiencyPct: row.effectiveCollection,
        minCollectionEfficiencyPct: row.minCollectionEfficiencyPct,
        gateStatus: row.gate.status,
        gateReasons: row.gate.reasons,
      })),
    };

    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "blackstart-erc-dsl-audit-summary.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section aria-labelledby={headingId} className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-[rgba(148,163,184,0.14)] pb-5 sm:flex-row sm:items-center">
        <div>
          <span className="font-mono text-xs text-cyan-live">
            MODULE D · PERFORMANCE-GATED CAPITAL TRANCHE GOVERNANCE
          </span>
          <h1 id={headingId} className="mt-1 text-2xl font-bold tracking-tight text-text-primary">
            JV Management Contract Milestones &amp; Automated Gate Locks
          </h1>
          <p className="mt-1 text-sm text-text-muted">
            Programmatically locks provincial CAPEX disbursements when EC Data Confidence &lt; 95%,
            3-month rolling DSL misses the contracted target, or collection efficiency falls below
            the contracted floor.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportErcReport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-live/45 bg-cyan-live/15 px-3.5 py-2 font-mono text-xs font-semibold text-cyan-live hover:bg-cyan-live/25"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export ERC Audit JSON</span>
          </button>
          <Link
            href="/dashboard/erc-report"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[rgba(148,163,184,0.2)] bg-surface px-3.5 py-2 font-mono text-xs text-text-primary hover:bg-surface-elevated"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>ERC Report &amp; Sign-Off (PDF)</span>
          </Link>
        </div>
      </div>

      {/* First-Year ROI Calculator + Gate Lock Override Simulator */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="rounded-xl border border-[rgba(148,163,184,0.14)] bg-surface/90 p-5 backdrop-blur lg:col-span-7">
          <h2 className="text-sm font-semibold text-text-primary">
            First-Year Turnaround ROI Calculator (PHP)
          </h2>
          <div className="mt-4">
            <div className="flex justify-between text-xs">
              <label htmlFor="roi-outlay" className="text-text-muted">
                Year-1 Blackstart Software &amp; Metering CAPEX Outlay
              </label>
              <span className="tabular-nums-mono font-semibold text-cyan-live">
                {formatPHP(softwareCapexOutlayPhp)}
              </span>
            </div>
            <input
              id="roi-outlay"
              type="range"
              min={50_000_000}
              max={600_000_000}
              step={5_000_000}
              value={softwareCapexOutlayPhp}
              onChange={(e) => setSoftwareCapexOutlayPhp(Number(e.target.value))}
              className="mt-2 w-full accent-[#22D3EE]"
            />
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-[rgba(148,163,184,0.14)] bg-obsidian p-3.5">
              <div className="font-mono text-[11px] text-text-muted">RECOVERABLE LOSS CASHFLOW</div>
              <div className="tabular-nums-mono mt-1 text-lg font-bold text-emerald-stable">
                {formatPHPCompact(totalAnnualRecoveredPhp)}/yr
              </div>
            </div>
            <div className="rounded-lg border border-[rgba(148,163,184,0.14)] bg-obsidian p-3.5">
              <div className="font-mono text-[11px] text-text-muted">NET YEAR-1 GAIN</div>
              <div className="tabular-nums-mono mt-1 text-lg font-bold text-cyan-live">
                {formatPHPCompact(netFirstYearGainPhp)}
              </div>
            </div>
            <div className="rounded-lg border border-[rgba(148,163,184,0.14)] bg-obsidian p-3.5">
              <div className="font-mono text-[11px] text-text-muted">ROI MULTIPLE</div>
              <div className="tabular-nums-mono mt-1 text-lg font-bold text-text-primary">
                {roiMultiple.toFixed(2)}x
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-[rgba(148,163,184,0.14)] bg-surface/90 p-5 backdrop-blur lg:col-span-5">
          <h2 className="text-sm font-semibold text-text-primary">
            Audit Gate Confidence Simulator
          </h2>
          <p className="mt-1 text-xs text-text-muted">
            Verify programmatic disbursement lock when EC billing integrity drops below 95.0%.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setSimulatedConfidenceOverride(null);
                setSimulatedCollectionOverride(null);
              }}
              className="rounded-md border border-[rgba(148,163,184,0.2)] bg-obsidian px-3 py-1.5 font-mono text-xs text-text-primary hover:border-cyan-live"
            >
              Use Live EC Scores
            </button>
            <button
              type="button"
              onClick={() => setSimulatedConfidenceOverride(89.5)}
              className="rounded-md border border-red-bleed/45 bg-red-bleed/10 px-3 py-1.5 font-mono text-xs text-red-bleed hover:bg-red-bleed/20"
            >
              Simulate 89.5% (Force Lock)
            </button>
            <button
              type="button"
              onClick={() => setSimulatedConfidenceOverride(97.5)}
              className="rounded-md border border-emerald-stable/45 bg-emerald-stable/10 px-3 py-1.5 font-mono text-xs text-emerald-stable hover:bg-emerald-stable/20"
            >
              Simulate 97.5% Audit Pass
            </button>
            <button
              type="button"
              onClick={() => setSimulatedCollectionOverride(91.0)}
              className="rounded-md border border-amber-alert/45 bg-amber-alert/10 px-3 py-1.5 font-mono text-xs text-amber-alert hover:bg-amber-alert/20"
            >
              Simulate 91% Collection Shortfall
            </button>
          </div>
          <p className="mt-3 font-mono text-[11px] text-text-muted">
            Gate rule: confidence ≥ 95% · rolling DSL ≤ target · collection efficiency ≥ 95%
          </p>
        </div>
      </div>

      {/* Responsive Tranche Governance Table */}
      <div className="rounded-xl border border-[rgba(148,163,184,0.14)] bg-surface/90 p-5 backdrop-blur">
        <div
          tabIndex={0}
          role="region"
          aria-labelledby={tableCaptionId}
          className="table-region"
        >
          <table className="responsive-grid-table w-full border-collapse text-left text-xs">
            <caption
              id={tableCaptionId}
              className="mb-3 text-left text-sm font-semibold text-text-primary"
            >
              Partner EC Tranche Disbursement Matrix
              <span className="ml-2 font-mono text-[11px] font-normal text-text-muted">
                (synthetic demo data)
              </span>
            </caption>
            <thead>
              <tr className="border-b border-[rgba(148,163,184,0.18)] font-mono text-[11px] text-text-muted">
                <th className="py-2.5 pr-4">EC</th>
                <th className="py-2.5 pr-4">MILESTONE</th>
                <th className="py-2.5 pr-4">ALLOCATION (PHP)</th>
                <th className="py-2.5 pr-4">ROLLING DSL / TARGET</th>
                <th className="py-2.5 pr-4">CONFIDENCE</th>
                <th className="py-2.5 pr-4">COLLECTION</th>
                <th className="py-2.5 pr-4">GATE STATUS</th>
                <th className="py-2.5">RULE EVALUATION</th>
              </tr>
            </thead>
            <tbody>
              {evaluatedRows.map((row) => (
                <tr
                  key={row.id}
                  className="border-b border-[rgba(148,163,184,0.1)] text-text-primary"
                >
                  <th scope="row" className="py-2.5 pr-4 font-mono font-semibold text-cyan-live">
                    {row.ecCode}
                  </th>
                  <td data-label="Milestone" className="py-2.5 pr-4">
                    {row.milestoneName}
                  </td>
                  <td data-label="Allocation" className="tabular-nums-mono py-2.5 pr-4">
                    {formatPHP(row.allocatedPhp)}
                  </td>
                  <td data-label="Rolling / Target" className="tabular-nums-mono py-2.5 pr-4">
                    {row.rolling3MoDslPct.toFixed(2)}% / {row.targetDslPct.toFixed(2)}%
                  </td>
                  <td data-label="Confidence" className="tabular-nums-mono py-2.5 pr-4">
                    {row.effectiveConfidence.toFixed(1)}%
                  </td>
                  <td data-label="Collection" className="tabular-nums-mono py-2.5 pr-4">
                    {row.effectiveCollection.toFixed(1)}%
                  </td>
                  <td data-label="Gate" className="py-2.5 pr-4 font-mono">
                    {row.gate.status === "RELEASED" ? (
                      <span className="inline-flex items-center gap-1 text-emerald-stable">
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        RELEASED
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-amber-alert">
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        GATE_LOCKED
                      </span>
                    )}
                  </td>
                  <td data-label="Rule" className="py-2.5 text-text-muted">
                    {row.gate.reasons.length === 0
                      ? "All milestone & confidence gates passed."
                      : row.gate.reasons.join(" · ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
