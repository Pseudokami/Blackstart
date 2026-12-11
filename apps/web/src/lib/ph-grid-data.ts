import type { FeederTelemetryInput } from "@/lib/schemas";

export interface ElectricCooperativeProfile {
  ecCode: string;
  ecName: string;
  province: string;
  ercCluster: "Cluster 1" | "Cluster 2" | "Cluster 3";
  ercCapPct: number;
  blendedCostPhpKwh: number;
  baselineDslPct: number;
  dataConfidenceScore: number;
  substation: string;
  /** Approximate substation location (decimal degrees, WGS84) for the feeder map. */
  substationLat: number;
  substationLon: number;
}

export interface CapitalTrancheMilestone {
  id: string;
  ecCode: string;
  ecName: string;
  trancheNumber: 1 | 2 | 3;
  milestoneName: string;
  allocatedPhp: number;
  targetDslPct: number;
  rolling3MoDslPct: number;
  dataConfidenceScore: number;
  minConfidenceScore: number;
  /** Billed-vs-collected revenue ratio (synthetic demo figure). */
  collectionEfficiencyPct: number;
  /** Contracted collection floor; team assumption pending JV term sheet. */
  minCollectionEfficiencyPct: number;
  annualRecoverablePhp: number;
}

export interface WesmTickerInterval {
  intervalLabel: string;
  region: "LUZON";
  clearingPricePhpKwh: number;
  reserveMarginMw: number;
  paxSilicaMw: number;
  status: "NORMAL" | "YELLOW ALERT" | "RED ALERT";
}

export const PARTNER_ECS: ReadonlyArray<ElectricCooperativeProfile> = [
  {
    ecCode: "SORECO-II",
    ecName: "Sorsogon II Electric Cooperative",
    province: "Sorsogon",
    ercCluster: "Cluster 2",
    ercCapPct: 10.25,
    blendedCostPhpKwh: 7.85,
    baselineDslPct: 18.8,
    dataConfidenceScore: 91.4,
    substation: "Sorsogon 69kV",
    substationLat: 12.97,
    substationLon: 123.99,
  },
  {
    ecCode: "QUEZELCO-I",
    ecName: "Quezon I Electric Cooperative",
    province: "Quezon",
    ercCluster: "Cluster 3",
    ercCapPct: 8.25,
    blendedCostPhpKwh: 7.62,
    baselineDslPct: 16.4,
    dataConfidenceScore: 96.8,
    substation: "Gumaca 69kV",
    substationLat: 13.92,
    substationLon: 122.1,
  },
  {
    ecCode: "NEECO-I",
    ecName: "Nueva Ecija I Electric Cooperative",
    province: "Nueva Ecija",
    ercCluster: "Cluster 3",
    ercCapPct: 8.25,
    blendedCostPhpKwh: 7.48,
    baselineDslPct: 14.2,
    dataConfidenceScore: 97.9,
    substation: "Cabanatuan 69kV",
    substationLat: 15.49,
    substationLon: 120.97,
  },
];

/**
 * Deterministic 45-feeder portfolio (15 feeders x 3 rural ECs, 14.2%-18.8% losses).
 */
export const PORTFOLIO_FEEDERS_45: ReadonlyArray<FeederTelemetryInput> = PARTNER_ECS.flatMap(
  (ec, ecIdx) =>
    Array.from({ length: 15 }, (_, idx) => {
      const fNum = idx + 1;
      const purchased = 940_000 + fNum * 48_000 + ecIdx * 35_000;
      const dslVariation = ((fNum * 7 + ecIdx * 3) % 9) * 0.28 - 1.1;
      const dslPct = Math.max(9.8, Math.min(20.4, ec.baselineDslPct + dslVariation));
      const billed = Math.round(purchased * (1 - dslPct / 100));
      const voltagePu = Number((0.986 - (fNum % 6) * 0.013).toFixed(4));
      const powerFactor = Number((0.948 - (fNum % 5) * 0.024).toFixed(3));
      const txLoad = Number((66 + ((fNum * 5 + ecIdx * 4) % 34)).toFixed(1));

      return {
        feeder_code: `${ec.ecCode}-FDR-${String(fNum).padStart(2, "0")}`,
        ec_code: ec.ecCode,
        erc_cap_pct: ec.ercCapPct,
        energy_purchased_kwh: purchased,
        energy_billed_kwh: billed,
        avg_voltage_pu: voltagePu,
        avg_power_factor: powerFactor,
        transformer_load_pct: txLoad,
        blended_cost_php_kwh: ec.blendedCostPhpKwh,
      };
    }),
);

export const JV_CAPITAL_TRANCHES: ReadonlyArray<CapitalTrancheMilestone> = [
  {
    id: "tranche-soreco-1",
    ecCode: "SORECO-II",
    ecName: "Sorsogon II Electric Cooperative",
    trancheNumber: 1,
    milestoneName: "Tranche 1: Automated Metering & GIS Audit",
    allocatedPhp: 180_000_000,
    targetDslPct: 17.5,
    rolling3MoDslPct: 18.6,
    dataConfidenceScore: 91.4,
    minConfidenceScore: 95.0,
    collectionEfficiencyPct: 88.7,
    minCollectionEfficiencyPct: 95.0,
    annualRecoverablePhp: 148_500_000,
  },
  {
    id: "tranche-soreco-2",
    ecCode: "SORECO-II",
    ecName: "Sorsogon II Electric Cooperative",
    trancheNumber: 2,
    milestoneName: "Tranche 2: 13.2kV Feeder Reconductor & Reclosing",
    allocatedPhp: 420_000_000,
    targetDslPct: 13.0,
    rolling3MoDslPct: 18.6,
    dataConfidenceScore: 91.4,
    minConfidenceScore: 95.0,
    collectionEfficiencyPct: 88.7,
    minCollectionEfficiencyPct: 95.0,
    annualRecoverablePhp: 312_000_000,
  },
  {
    id: "tranche-soreco-3",
    ecCode: "SORECO-II",
    ecName: "Sorsogon II Electric Cooperative",
    trancheNumber: 3,
    milestoneName: "Tranche 3: ERC Cluster 2 Cap Compliance Bonus",
    allocatedPhp: 210_000_000,
    targetDslPct: 10.25,
    rolling3MoDslPct: 18.6,
    dataConfidenceScore: 91.4,
    minConfidenceScore: 95.0,
    collectionEfficiencyPct: 88.7,
    minCollectionEfficiencyPct: 95.0,
    annualRecoverablePhp: 445_000_000,
  },
  {
    id: "tranche-quezelco-1",
    ecCode: "QUEZELCO-I",
    ecName: "Quezon I Electric Cooperative",
    trancheNumber: 1,
    milestoneName: "Tranche 1: Automated Metering & GIS Audit",
    allocatedPhp: 145_000_000,
    targetDslPct: 16.5,
    rolling3MoDslPct: 16.1,
    dataConfidenceScore: 96.8,
    minConfidenceScore: 95.0,
    collectionEfficiencyPct: 96.2,
    minCollectionEfficiencyPct: 95.0,
    annualRecoverablePhp: 134_200_000,
  },
  {
    id: "tranche-quezelco-2",
    ecCode: "QUEZELCO-I",
    ecName: "Quezon I Electric Cooperative",
    trancheNumber: 2,
    milestoneName: "Tranche 2: Capacitor Banks & Pilferage Sweep",
    allocatedPhp: 360_000_000,
    targetDslPct: 12.0,
    rolling3MoDslPct: 16.1,
    dataConfidenceScore: 96.8,
    minConfidenceScore: 95.0,
    collectionEfficiencyPct: 96.2,
    minCollectionEfficiencyPct: 95.0,
    annualRecoverablePhp: 288_400_000,
  },
  {
    id: "tranche-neeco-1",
    ecCode: "NEECO-I",
    ecName: "Nueva Ecija I Electric Cooperative",
    trancheNumber: 1,
    milestoneName: "Tranche 1: Automated Metering & GIS Audit",
    allocatedPhp: 120_000_000,
    targetDslPct: 14.5,
    rolling3MoDslPct: 13.9,
    dataConfidenceScore: 97.9,
    minConfidenceScore: 95.0,
    collectionEfficiencyPct: 97.4,
    minCollectionEfficiencyPct: 95.0,
    annualRecoverablePhp: 118_900_000,
  },
  {
    id: "tranche-neeco-2",
    ecCode: "NEECO-I",
    ecName: "Nueva Ecija I Electric Cooperative",
    trancheNumber: 2,
    milestoneName: "Tranche 2: Feeder Balancing & Transformer Replacement",
    allocatedPhp: 290_000_000,
    targetDslPct: 11.2,
    rolling3MoDslPct: 13.9,
    dataConfidenceScore: 97.9,
    minConfidenceScore: 95.0,
    collectionEfficiencyPct: 97.4,
    minCollectionEfficiencyPct: 95.0,
    annualRecoverablePhp: 256_000_000,
  },
];

export const LUZON_WESM_TICKERS: ReadonlyArray<WesmTickerInterval> = [
  {
    intervalLabel: "11:00 PHT",
    region: "LUZON",
    clearingPricePhpKwh: 6.42,
    reserveMarginMw: 940,
    paxSilicaMw: 1050,
    status: "NORMAL",
  },
  {
    intervalLabel: "13:00 PHT",
    region: "LUZON",
    clearingPricePhpKwh: 8.15,
    reserveMarginMw: 510,
    paxSilicaMw: 1650,
    status: "YELLOW ALERT",
  },
  {
    intervalLabel: "15:00 PHT",
    region: "LUZON",
    clearingPricePhpKwh: 9.84,
    reserveMarginMw: 215,
    paxSilicaMw: 2400,
    status: "RED ALERT",
  },
];

export const SAMPLE_MESSY_EC_CSV = [
  "Acct_No,Feeder ID,Bill Month,Purchased_kWh,Billed_kWh,Voltage_PU,PF_Avg,Tx_Load_Pct",
  "\"=HYPERLINK(\"\"http://evil.example\"\",\"\"PH-EC-10042\"\")\",SORECO-FDR-01,2026-11,1280000,1035000,0.942,0.86,91.2",
  "+PH-EC-10043,SORECO-FDR-02,2026-11,1150000,938000,0.931,0.82,95.4",
  "-PH-EC-10044,QUEZELCO-FDR-04,2026-11,1095000,912000,0.958,0.89,84.0",
  "@PH-EC-10045,QUEZELCO-FDR-07,2026-11,1220000,1018000,0.949,0.85,88.5",
  "PH-EC-10046,NEECO-FDR-03,2026-11,1040000,894000,0.974,0.92,76.3",
  "PH-EC-10047,NEECO-FDR-11,2026-11,1310000,1112000,0.981,0.94,72.1",
].join("\n");
