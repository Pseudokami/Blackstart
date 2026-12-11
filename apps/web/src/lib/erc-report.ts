import { disaggregateFeedersFallback, evaluateTrancheGate } from "@/lib/domain-engines";
import { DEFAULT_ORGANIZATION_ID } from "@/lib/ph-format";
import { JV_CAPITAL_TRANCHES, PARTNER_ECS, PORTFOLIO_FEEDERS_45 } from "@/lib/ph-grid-data";

/**
 * ERC Distribution System Loss Segregation report data. Pure and deterministic, so the page
 * that renders the report and the server that fingerprints it for sign-off use the same figures.
 */

export const ERC_REPORT_CONFIDENCE_PCT = 95.4;
export const ERC_REPORT_CONTRACTED_TARGET_DSL_PCT = 12.5;

export interface EcSegregationRow {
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

type AnalyzedFeeder = ReturnType<typeof disaggregateFeedersFallback>["feeders"][number];

export function buildErcReport() {
  const analysis = disaggregateFeedersFallback(
    DEFAULT_ORGANIZATION_ID,
    PORTFOLIO_FEEDERS_45,
    ERC_REPORT_CONFIDENCE_PCT,
    ERC_REPORT_CONTRACTED_TARGET_DSL_PCT,
    0,
  );
  const purchasedByFeeder = new Map(
    PORTFOLIO_FEEDERS_45.map((f) => [f.feeder_code, f.energy_purchased_kwh]),
  );

  const rows = PARTNER_ECS.map((ec): EcSegregationRow => {
    const feeders = analysis.feeders.filter((f) => f.ec_code === ec.ecCode);
    const purchasedKwh = feeders.reduce((acc, f) => acc + (purchasedByFeeder.get(f.feeder_code) ?? 0), 0);
    // Energy-weighted averages so large feeders count proportionally.
    const weighted = (pick: (f: AnalyzedFeeder) => number): number =>
      purchasedKwh > 0
        ? feeders.reduce((acc, f) => acc + pick(f) * (purchasedByFeeder.get(f.feeder_code) ?? 0), 0) /
          purchasedKwh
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

  const topFeeders = [...analysis.feeders]
    .sort((a, b) => b.monthly_unrecovered_bleed_php - a.monthly_unrecovered_bleed_php)
    .slice(0, 10);

  const tranches = JV_CAPITAL_TRANCHES.map((t) => ({
    ...t,
    gate: evaluateTrancheGate(t.dataConfidenceScore, t.rolling3MoDslPct, t.targetDslPct, t.minConfidenceScore, {
      collectionEfficiencyPct: t.collectionEfficiencyPct,
      minCollectionEfficiencyPct: t.minCollectionEfficiencyPct,
    }),
  }));

  const portfolioPurchased = rows.reduce((acc, r) => acc + r.purchasedKwh, 0);
  const portfolioMonthlyBleed = rows.reduce((acc, r) => acc + r.monthlyBleedPhp, 0);
  const portfolioDsl =
    portfolioPurchased > 0
      ? rows.reduce((acc, r) => acc + r.totalDslPct * r.purchasedKwh, 0) / portfolioPurchased
      : 0;
  const lockedAllocation = tranches
    .filter((t) => t.gate.status === "GATE_LOCKED")
    .reduce((acc, t) => acc + t.allocatedPhp, 0);

  return { rows, topFeeders, tranches, portfolioPurchased, portfolioMonthlyBleed, portfolioDsl, lockedAllocation };
}

/**
 * Canonical, rounding-stable representation of the report's figures for one period.
 * Hashing this string gives the fingerprint stored with each sign-off.
 */
export function canonicalErcReportFigures(period: string): string {
  const report = buildErcReport();
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return JSON.stringify({
    period,
    ecs: report.rows.map((row) => [
      row.ecCode,
      row.ercCapPct,
      row.feederCount,
      Math.round(row.purchasedKwh),
      r2(row.totalDslPct),
      r2(row.technicalPct),
      r2(row.nonTechnicalPct),
      Math.round(row.monthlyBleedPhp),
    ]),
    tranches: report.tranches.map((t) => [t.ecCode, t.trancheNumber, t.allocatedPhp, t.gate.status]),
  });
}

/** Current reporting month in Asia/Manila, formatted YYYY-MM. */
export function currentManilaReportPeriod(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  return `${year}-${month}`;
}

export const SIGNATORY_SLOTS = [
  { slot: "PREPARED", title: "Prepared by", role: "Field Auditor", label: "Field Auditor / Data Steward" },
  { slot: "REVIEWED", title: "Reviewed by", role: "EC General Manager", label: "EC General Manager" },
  { slot: "APPROVED", title: "Approved by", role: "CEO Portfolio View", label: "CEO Portfolio Sponsor (Distribution Utility)" },
  { slot: "NOTED", title: "Noted by", role: "ERC Compliance Read-Only", label: "ERC Compliance Officer" },
] as const;

export type SignatorySlot = (typeof SIGNATORY_SLOTS)[number]["slot"];
