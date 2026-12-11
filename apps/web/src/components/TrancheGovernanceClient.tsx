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
      <div className="module-header flex flex-col justify-between gap-4 border-b border-[rgba(200,192,176,0.14)] pb-6 sm:flex-row sm:items-center">
        <div>
          <span className="font-mono text-[11px] tracking-[0.2em] text-accent">
            MODULE D · PERFORMANCE-GATED CAPITAL TRANCHE GOVERNANCE
          </span>
          <h1 id={headingId} className="mt-3 font-display text-4xl font-medium leading-tight text-text-primary">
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
            className="inline-flex items-center gap-1.5 border border-accent/45 bg-accent/15 px-3.5 py-2 font-mono text-xs font-semibold text-accent hover:bg-accent/25"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export ERC Audit JSON</span>
          </button>
          <Link
            href="/dashboard/erc-report"
            className="inline-flex items-center gap-1.5 border border-[rgba(200,192,176,0.2)] bg-surface px-3.5 py-2 font-mono text-xs text-text-primary hover:bg-surface-elevated"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>ERC Report &amp; Sign-Off (PDF)</span>
          </Link>
        </div>
      </div>

      {/* First-Year ROI Calculator + Gate Lock Override Simulator */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="border border-[rgba(200,192,176,0.14)] bg-surface/90 p-5 lg:col-span-7">
          <h2 className="text-[11px] font-medium uppercase tracking-[0.16em] text-text-primary">
            First-Year Turnaround ROI Calculator (PHP)
          </h2>
          <div className="mt-4">
            <div className="flex justify-between text-xs">
              <label htmlFor="roi-outlay" className="text-text-muted">
                Year-1 Blackstart Software &amp; Metering CAPEX Outlay
              </label>
              <span className="tabular-nums-mono font-semibold text-accent">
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
              className="mt-2 w-full accent-[#C9B27C]"
            />
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <div className="border border-[rgba(200,192,176,0.14)] bg-obsidian p-3.5">
              <div className="font-mono text-[11px] text-text-muted">RECOVERABLE LOSS CASHFLOW</div>
              <div className="tabular-nums-mono mt-1 text-lg font-bold text-pass">
                {formatPHPCompact(totalAnnualRecoveredPhp)}/yr
              </div>
            </div>
            <div className="border border-[rgba(200,192,176,0.14)] bg-obsidian p-3.5">
              <div className="font-mono text-[11px] text-text-muted">NET YEAR-1 GAIN</div>
              <div className="tabular-nums-mono mt-1 text-lg font-bold text-accent">
                {formatPHPCompact(netFirstYearGainPhp)}
              </div>
            </div>
            <div className="border border-[rgba(200,192,176,0.14)] bg-obsidian p-3.5">
              <div className="font-mono text-[11px] text-text-muted">ROI MULTIPLE</div>
              <div className="tabular-nums-mono mt-1 text-lg font-bold text-text-primary">
                {roiMultiple.toFixed(2)}x
              </div>
            </div>
          </div>
        </div>

        <div className="border border-[rgba(200,192,176,0.14)] bg-surface/90 p-5 lg:col-span-5">
          <h2 className="text-[11px] font-medium uppercase tracking-[0.16em] text-text-primary">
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
              className="border border-[rgba(200,192,176,0.2)] bg-obsidian px-3 py-1.5 font-mono text-xs text-text-primary hover:border-accent"
            >
              Use Live EC Scores
            </button>
            <button
              type="button"
              onClick={() => setSimulatedConfidenceOverride(89.5)}
              className="border border-bleed/45 bg-bleed/10 px-3 py-1.5 font-mono text-xs text-bleed hover:bg-bleed/20"
            >
              Simulate 89.5% (Force Lock)
            </button>
            <button
              type="button"
              onClick={() => setSimulatedConfidenceOverride(97.5)}
              className="border border-pass/45 bg-pass/10 px-3 py-1.5 font-mono text-xs text-pass hover:bg-pass/20"
            >
              Simulate 97.5% Audit Pass
            </button>
            <button
              type="button"
              onClick={() => setSimulatedCollectionOverride(91.0)}
              className="border border-warn/45 bg-warn/10 px-3 py-1.5 font-mono text-xs text-warn hover:bg-warn/20"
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
      <div className="border border-[rgba(200,192,176,0.14)] bg-surface/90 p-5">
        <div
          tabIndex={0}
          role="region"
          aria-labelledby={tableCaptionId}
          className="table-region"
        >
          <table className="responsive-grid-table w-full border-collapse text-left text-xs">
            <caption
              id={tableCaptionId}
              className="mb-4 text-left font-display text-2xl font-medium text-text-primary"
            >
              Partner EC Tranche Disbursement Matrix
              <span className="ml-2 font-mono text-[11px] font-normal text-text-muted">
                (synthetic demo data)
              </span>
            </caption>
            <thead>
              <tr className="border-b border-[rgba(200,192,176,0.18)] font-mono text-[11px] text-text-muted">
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
                  className="border-b border-[rgba(200,192,176,0.1)] text-text-primary"
                >
                  <th scope="row" className="py-2.5 pr-4 font-mono font-semibold text-accent">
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
                      <span className="inline-flex items-center gap-1 text-pass">
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        RELEASED
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-warn">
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
