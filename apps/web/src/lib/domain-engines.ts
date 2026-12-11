import type {
  DisaggregatedFeederResult,
  FeederAnalysisResponse,
  FeederTelemetryInput,
  MacroMonthPoint,
  MacroStressRequest,
  MacroStressResponse,
} from "@/lib/schemas";

const FORMULA_TRIGGERS = new Set(["=", "+", "-", "@"]);

export interface SanitizedCellResult {
  value: string;
  sanitized: boolean;
}

export interface ParsedEcUploadRow {
  accountNumber: string;
  feederCode: string;
  billingPeriod: string;
  energyPurchasedKwh: number;
  energyBilledKwh: number;
  avgVoltagePu: number;
  avgPowerFactor: number;
  transformerLoadPct: number;
}

export interface ParsedEcCsvBatch {
  rows: ParsedEcUploadRow[];
  sanitizedCellCount: number;
  dataConfidenceScore: number;
  mappedColumns: Record<string, string>;
}

export interface TrancheGateEvaluation {
  status: "RELEASED" | "GATE_LOCKED";
  reasons: string[];
}

/**
 * Strip leading spreadsheet formula-injection characters (=, +, -, @) iteratively.
 */
export function sanitizeCell(raw: string): SanitizedCellResult {
  let current = raw.replace(/\r/g, "").trim();
  let sanitized = false;

  while (current.length > 0) {
    const ch = current.charAt(0);
    if (FORMULA_TRIGGERS.has(ch) || ch === "\t" || ch === "\n") {
      current = current.slice(1).trimStart();
      sanitized = true;
      continue;
    }
    break;
  }

  return { value: current, sanitized };
}

/**
 * Fuzzy column header mapper supporting messy rural EC billing/substation spreadsheets.
 */
const CANONICAL_COLUMN_ALIASES: Readonly<Record<keyof ParsedEcUploadRow, readonly string[]>> = {
  accountNumber: ["account_number", "acct_no", "acct", "consumer_id", "account_id", "meter_acct"],
  feederCode: ["feeder_code", "feeder_id", "feeder", "fdr_code", "line_id"],
  billingPeriod: ["billing_period", "bill_month", "period", "month", "billing_month"],
  energyPurchasedKwh: ["energy_purchased_kwh", "purchased_kwh", "kwh_purchased", "kwh_in", "input_kwh"],
  energyBilledKwh: ["energy_billed_kwh", "billed_kwh", "kwh_billed", "kwh_sold", "kwh_consumed"],
  avgVoltagePu: ["avg_voltage_pu", "voltage_pu", "v_pu", "voltage"],
  avgPowerFactor: ["avg_power_factor", "power_factor", "pf_avg", "pf"],
  transformerLoadPct: ["transformer_load_pct", "tx_load_pct", "tx_load", "load_pct"],
};

export function mapFuzzyCsvHeaders(rawHeaders: ReadonlyArray<string>): {
  indices: Record<keyof ParsedEcUploadRow, number>;
  mappedColumns: Record<string, string>;
} {
  const normalized = rawHeaders.map((h) =>
    sanitizeCell(h).value.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""),
  );

  const indices = {} as Record<keyof ParsedEcUploadRow, number>;
  const mappedColumns: Record<string, string> = {};

  (Object.keys(CANONICAL_COLUMN_ALIASES) as Array<keyof ParsedEcUploadRow>).forEach((canonical) => {
    const aliases = CANONICAL_COLUMN_ALIASES[canonical];
    const idx = normalized.findIndex((header) => aliases.includes(header));
    if (idx === -1) {
      throw new Error(`Unable to map required EC column "${canonical}" from headers: [${rawHeaders.join(", ")}]`);
    }
    indices[canonical] = idx;
    mappedColumns[canonical] = rawHeaders[idx] ?? canonical;
  });

  return { indices, mappedColumns };
}

function parseCsvMatrix(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const text = csvText.charCodeAt(0) === 0xfeff ? csvText.slice(1) : csvText;

  for (let i = 0; i < text.length; i += 1) {
    const c = text.charAt(i);
    if (inQuotes) {
      if (c === '"') {
        if (text.charAt(i + 1) === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
      continue;
    }
    if (c === '"') {
      inQuotes = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      if (row.some((cell) => cell.trim().length > 0)) {
        rows.push(row);
      }
      row = [];
      field = "";
    } else if (c !== "\r") {
      field += c;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.trim().length > 0)) {
      rows.push(row);
    }
  }
  return rows;
}

export function parseHardenedEcCsv(csvText: string): ParsedEcCsvBatch {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) {
    throw new Error("CSV must contain a header row and at least one telemetry record.");
  }

  const headerRow = matrix[0];
  if (headerRow === undefined) {
    throw new Error("Missing CSV header row.");
  }

  const { indices, mappedColumns } = mapFuzzyCsvHeaders(headerRow);
  const rows: ParsedEcUploadRow[] = [];
  let sanitizedCellCount = 0;
  let integrityPenalties = 0;

  for (let r = 1; r < matrix.length; r += 1) {
    const rawRow = matrix[r];
    if (rawRow === undefined) {
      continue;
    }

    const readSanitized = (col: keyof ParsedEcUploadRow): string => {
      const idx = indices[col];
      const cell = rawRow[idx] ?? "";
      const res = sanitizeCell(cell);
      if (res.sanitized) {
        sanitizedCellCount += 1;
      }
      return res.value;
    };

    const purchased = Number(readSanitized("energyPurchasedKwh"));
    const billed = Number(readSanitized("energyBilledKwh"));
    const voltage = Number(readSanitized("avgVoltagePu"));
    const pf = Number(readSanitized("avgPowerFactor"));
    const txLoad = Number(readSanitized("transformerLoadPct"));

    if (!Number.isFinite(purchased) || purchased <= 0) {
      throw new Error(`Row ${r + 1}: invalid purchased kWh.`);
    }
    if (!Number.isFinite(billed) || billed < 0) {
      throw new Error(`Row ${r + 1}: invalid billed kWh.`);
    }
    if (billed > purchased) {
      integrityPenalties += 4;
    }
    if (!Number.isFinite(voltage) || voltage <= 0 || voltage > 2.0) {
      integrityPenalties += 2;
    }

    rows.push({
      accountNumber: readSanitized("accountNumber"),
      feederCode: readSanitized("feederCode"),
      billingPeriod: readSanitized("billingPeriod"),
      energyPurchasedKwh: purchased,
      energyBilledKwh: Math.min(billed, purchased),
      avgVoltagePu: Number.isFinite(voltage) && voltage > 0 ? Math.min(2.0, voltage) : 0.96,
      avgPowerFactor: Number.isFinite(pf) && pf >= 0 && pf <= 1 ? pf : 0.88,
      transformerLoadPct: Number.isFinite(txLoad) && txLoad >= 0 ? Math.min(200, txLoad) : 78,
    });
  }

  const formulaPenalty = Math.min(3.5, sanitizedCellCount * 0.45);
  const dataConfidenceScore = Number(
    Math.max(72.0, 99.2 - formulaPenalty - integrityPenalties).toFixed(2),
  );

  return {
    rows,
    sanitizedCellCount,
    dataConfidenceScore,
    mappedColumns,
  };
}

/**
 * Unrecovered Monthly Cash Bleed above ERC DSL cap (PHP):
 * Excess Loss % x Energy Purchased kWh x Blended Gen/Trans Cost PHP/kWh
 */
export function calculateExcessLossBleedPhp(
  totalDslPct: number,
  ercCapPct: number,
  energyPurchasedKwh: number,
  blendedCostPhpKwh: number,
): number {
  const excessPct = Math.max(0, totalDslPct - ercCapPct);
  return Number(((excessPct / 100) * energyPurchasedKwh * blendedCostPhpKwh).toFixed(2));
}

/**
 * Programmatic Tranche Gate Lock: blocks disbursement if Data Confidence < 95%
 * OR verified 3-month rolling DSL exceeds contracted reduction threshold.
 */
export function evaluateTrancheGate(
  dataConfidenceScore: number,
  rolling3MoDslPct: number,
  targetDslPct: number,
  minConfidenceScore = 95.0,
  collection?: { collectionEfficiencyPct: number; minCollectionEfficiencyPct: number },
): TrancheGateEvaluation {
  const reasons: string[] = [];
  if (dataConfidenceScore < minConfidenceScore) {
    reasons.push(
      `Data Confidence ${dataConfidenceScore.toFixed(1)}% < ${minConfidenceScore.toFixed(1)}% audit threshold`,
    );
  }
  if (rolling3MoDslPct > targetDslPct) {
    reasons.push(
      `3-Mo Rolling DSL ${rolling3MoDslPct.toFixed(2)}% > ${targetDslPct.toFixed(2)}% milestone target`,
    );
  }
  if (
    collection !== undefined &&
    collection.collectionEfficiencyPct < collection.minCollectionEfficiencyPct
  ) {
    reasons.push(
      `Collection Efficiency ${collection.collectionEfficiencyPct.toFixed(1)}% < ${collection.minCollectionEfficiencyPct.toFixed(1)}% contracted floor`,
    );
  }
  return {
    status: reasons.length === 0 ? "RELEASED" : "GATE_LOCKED",
    reasons,
  };
}

export function disaggregateFeedersFallback(
  organizationId: string,
  feeders: ReadonlyArray<FeederTelemetryInput>,
  dataConfidenceScore: number,
  contractedTargetDslPct: number,
  hashedAccountCount = 0,
): FeederAnalysisResponse {
  const disaggregated: DisaggregatedFeederResult[] = feeders.map((feeder) => {
    const totalDsl = Math.max(
      0,
      ((feeder.energy_purchased_kwh - feeder.energy_billed_kwh) / feeder.energy_purchased_kwh) * 100,
    );
    const voltageSag = Math.max(0, 1.0 - feeder.avg_voltage_pu) * 42.0;
    const pfPenalty = Math.max(0, 0.96 - feeder.avg_power_factor) * 18.0;
    const loadComponent = 2.8 + (feeder.transformer_load_pct / 100) * 3.1;
    const technicalLoss = Math.min(totalDsl, Math.max(1.8, loadComponent + voltageSag + pfPenalty));
    const nonTechnicalLoss = Math.max(0, totalDsl - technicalLoss);
    const excessLoss = Math.max(0, totalDsl - feeder.erc_cap_pct);
    const monthlyBleed = calculateExcessLossBleedPhp(
      totalDsl,
      feeder.erc_cap_pct,
      feeder.energy_purchased_kwh,
      feeder.blended_cost_php_kwh,
    );
    const anomalyScore = Number((-excessLoss / 20).toFixed(4));
    const isAnomalous = excessLoss >= 4.0 || nonTechnicalLoss >= 7.5;

    const dominantDriver =
      excessLoss <= 0
        ? "WITHIN_ERC_CAP"
        : nonTechnicalLoss >= technicalLoss
          ? "NON_TECHNICAL_PILFERAGE"
          : "TECHNICAL_OVERLOAD";

    return {
      feeder_code: feeder.feeder_code,
      ec_code: feeder.ec_code,
      total_dsl_pct: Number(totalDsl.toFixed(2)),
      technical_loss_pct: Number(technicalLoss.toFixed(2)),
      non_technical_loss_pct: Number(nonTechnicalLoss.toFixed(2)),
      erc_cap_pct: Number(feeder.erc_cap_pct.toFixed(2)),
      excess_loss_pct: Number(excessLoss.toFixed(2)),
      monthly_unrecovered_bleed_php: monthlyBleed,
      isolation_forest_score: anomalyScore,
      is_anomalous: isAnomalous,
      dominant_driver: dominantDriver,
    };
  });

  disaggregated.sort((a, b) => b.monthly_unrecovered_bleed_php - a.monthly_unrecovered_bleed_php);

  const totalPurchased = feeders.reduce((acc, f) => acc + f.energy_purchased_kwh, 0);
  const totalBilled = feeders.reduce((acc, f) => acc + f.energy_billed_kwh, 0);
  const portfolioDsl =
    totalPurchased > 0 ? Math.max(0, ((totalPurchased - totalBilled) / totalPurchased) * 100) : 0;
  const totalBleed = disaggregated.reduce((acc, f) => acc + f.monthly_unrecovered_bleed_php, 0);

  const gate = evaluateTrancheGate(dataConfidenceScore, portfolioDsl, contractedTargetDslPct, 95.0);

  return {
    organization_id: organizationId,
    posture: "read-only-air-gapped",
    data_confidence_score: Number(dataConfidenceScore.toFixed(2)),
    portfolio_dsl_pct: Number(portfolioDsl.toFixed(2)),
    total_monthly_bleed_php: Number(totalBleed.toFixed(2)),
    tranche_gate_status: gate.status === "RELEASED" ? "ELIGIBLE" : "GATE_LOCKED",
    tranche_gate_reason:
      gate.reasons.length === 0
        ? "Tranche milestone satisfied: confidence >= 95.0% and DSL within target."
        : `Automated Gate Lock: ${gate.reasons.join("; ")}.`,
    hashed_account_count: hashedAccountCount,
    feeders: disaggregated,
    engine_source: "ts-fallback",
  };
}

const MONTH_LABELS = [
  "Dec 2026",
  "Jan 2027",
  "Feb 2027",
  "Mar 2027",
  "Apr 2027",
  "May 2027",
  "Jun 2027",
  "Jul 2027",
  "Aug 2027",
  "Sep 2027",
  "Oct 2027",
  "Nov 2027",
] as const;

const SEASONAL_PEAK_MW = [0, 60, 180, 420, 640, 690, 460, 210, 150, 110, 80, 40] as const;

/** Drag coefficients were calibrated against a 3 GW Pax Silica draw; larger draws scale linearly. */
const PAX_SILICA_REFERENCE_MW = 3000;

export function runDeterministicMacroStress(input: MacroStressRequest): MacroStressResponse {
  const baseLiquidityPhpB = 24.5;
  const paxSilicaDrawMw = input.pax_silica_peak_demand_mw * (input.pax_silica_grid_tap_pct / 100);
  const hydroDerateMw = 1350 * (input.el_nino_hydro_derating_pct / 100);
  const unhedgedRatio = 1 - input.psa_hedging_coverage_pct / 100;
  const fuelFactor = Math.max(0, input.fuel_shock_pct) / 100;

  let cumulativeDrag = 0;
  let minReserveMw = Infinity;
  let peakWesm = 0;

  const fanSeries: MacroMonthPoint[] = MONTH_LABELS.map((monthLabel, idx) => {
    const seasonalMw = SEASONAL_PEAK_MW[idx] ?? 0;
    const reserveMw = 2150 - paxSilicaDrawMw * 0.56 - hydroDerateMw - seasonalMw;
    const scarcityAdder = Math.max(0, (950 - reserveMw) / 220) * 1.95;
    const wesmPrice = (5.65 * (1 + fuelFactor * 0.58) + scarcityAdder) * 1.024;

    const monthlyDrag =
      unhedgedRatio * (wesmPrice - 5.2) * 0.42 +
      (paxSilicaDrawMw / PAX_SILICA_REFERENCE_MW) * 0.34 +
      (hydroDerateMw / 1350) * 0.22;
    cumulativeDrag += Math.max(0, monthlyDrag);

    const p50 = Math.max(2.5, baseLiquidityPhpB - cumulativeDrag * 0.52);
    const bandSpread = 0.55 + idx * 0.14 + unhedgedRatio * 1.45;
    const p10 = Math.max(2.0, p50 - bandSpread);
    const p90 = p50 + bandSpread * 0.92;

    if (reserveMw < minReserveMw) {
      minReserveMw = reserveMw;
    }
    if (wesmPrice > peakWesm) {
      peakWesm = wesmPrice;
    }

    return {
      month_label: monthLabel,
      p10_liquidity_php_b: Number(p10.toFixed(2)),
      p50_liquidity_php_b: Number(p50.toFixed(2)),
      p90_liquidity_php_b: Number(p90.toFixed(2)),
      projected_wesm_php_kwh: Number(wesmPrice.toFixed(2)),
      projected_reserve_margin_mw: Number(reserveMw.toFixed(1)),
    };
  });

  const terminal = fanSeries[fanSeries.length - 1];
  const p10CapexB = Math.max(0.35, ((terminal?.p10_liquidity_php_b ?? 8) - 8.0) * 0.24);
  const p50CapexB = Math.max(0.35, ((terminal?.p50_liquidity_php_b ?? 8) - 8.0) * 0.24);
  const p90CapexB = Math.max(0.35, ((terminal?.p90_liquidity_php_b ?? 8) - 8.0) * 0.24);

  const alertStatus =
    minReserveMw < 250 ? "RED ALERT" : minReserveMw < 650 ? "YELLOW ALERT" : "NORMAL";
  const ilpAdvisoryMw =
    alertStatus === "RED ALERT"
      ? Number(Math.max(150, 450 - minReserveMw).toFixed(1))
      : alertStatus === "YELLOW ALERT"
        ? Number((Math.max(60, 650 - minReserveMw) * 0.5).toFixed(1))
        : 0;

  return {
    posture: "read-only-air-gapped",
    timezone: "Asia/Manila",
    iterations: input.iterations,
    safe_capex_ceiling_php: Math.round(p50CapexB * 1_000_000_000),
    capex_p10_php: Math.round(p10CapexB * 1_000_000_000),
    capex_p50_php: Math.round(p50CapexB * 1_000_000_000),
    capex_p90_php: Math.round(p90CapexB * 1_000_000_000),
    projected_reserve_margin_mw: Number(minReserveMw.toFixed(1)),
    wesm_projected_php_kwh: Number(peakWesm.toFixed(2)),
    pax_silica_draw_mw: Number(paxSilicaDrawMw.toFixed(1)),
    grid_alert_status: alertStatus,
    ilp_dispatch_advisory_mw: ilpAdvisoryMw,
    fan_series: fanSeries,
    engine_source: "ts-fallback",
  };
}
