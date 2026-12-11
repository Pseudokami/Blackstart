import { randomUUID } from "node:crypto";
import { z } from "zod";
import { isDatabaseConfigured, isUniqueViolation, withTenantTransaction } from "@/lib/db";
import type { SignatorySlot } from "@/lib/erc-report";
import type { MacroStressRequest, MacroStressResponse } from "@/lib/schemas";
import type { EvaluatedTranche } from "@/lib/tranche-evaluation";

/**
 * Append-only governance records: ERC report sign-offs, saved macro stress scenarios and the
 * tranche gate decision log. Postgres when DATABASE_URL is set (RLS-scoped, see migration 006),
 * otherwise an in-memory store for local development.
 */

/* ------------------------------------------------------------------------------------------
 * Types returned to the API.
 * ---------------------------------------------------------------------------------------- */

export interface SignoffRecord {
  id: string;
  reportPeriod: string;
  slot: SignatorySlot;
  signerName: string;
  signerRole: string;
  reportDigest: string;
  signedAt: string;
}

export interface MacroRunRecord {
  id: string;
  label: string;
  params: MacroStressRequest;
  safeCapexCeilingPhp: number;
  capexP10Php: number;
  capexP50Php: number;
  capexP90Php: number;
  gridAlertStatus: string;
  paxSilicaDrawMw: number;
  ilpDispatchAdvisoryMw: number;
  engineSource: string;
  createdByName: string;
  createdAt: string;
}

export interface GateDecisionRow {
  ecCode: string;
  trancheNumber: number;
  milestoneName: string;
  allocatedPhp: number;
  dataConfidenceScore: number;
  rollingDslPct: number;
  targetDslPct: number;
  collectionEfficiencyPct: number;
  gateStatus: "RELEASED" | "GATE_LOCKED";
  reasons: string[];
}

export interface GateEvaluationRecord {
  evaluationId: string;
  scenario: "LIVE" | "SIMULATED";
  scenarioNote: string | null;
  decidedByName: string;
  createdAt: string;
  rows: GateDecisionRow[];
}

export class DuplicateSignoffError extends Error {
  constructor() {
    super("This line of the report has already been signed for this period.");
    this.name = "DuplicateSignoffError";
  }
}

/* ------------------------------------------------------------------------------------------
 * In-memory fallback (local development without Postgres).
 * ---------------------------------------------------------------------------------------- */

interface MemoryTenant {
  signoffs: SignoffRecord[];
  macroRuns: MacroRunRecord[];
  evaluations: GateEvaluationRecord[];
}

const globalForGovernance = globalThis as typeof globalThis & {
  __blackstartGovernance?: Map<string, MemoryTenant>;
};

function memoryTenant(organizationId: string): MemoryTenant {
  globalForGovernance.__blackstartGovernance ??= new Map();
  const store = globalForGovernance.__blackstartGovernance;
  let tenant = store.get(organizationId);
  if (tenant === undefined) {
    tenant = { signoffs: [], macroRuns: [], evaluations: [] };
    store.set(organizationId, tenant);
  }
  return tenant;
}

/* ------------------------------------------------------------------------------------------
 * ERC report sign-offs.
 * ---------------------------------------------------------------------------------------- */

const SignoffRowSchema = z.object({
  id: z.string(),
  report_period: z.string(),
  signatory_slot: z.enum(["PREPARED", "REVIEWED", "APPROVED", "NOTED"]),
  signer_name: z.string(),
  signer_role: z.string(),
  report_digest: z.string(),
  signed_at: z.coerce.date(),
});

export async function listSignoffs(organizationId: string, reportPeriod: string): Promise<SignoffRecord[]> {
  if (!isDatabaseConfigured()) {
    return memoryTenant(organizationId).signoffs.filter((s) => s.reportPeriod === reportPeriod);
  }
  return withTenantTransaction(organizationId, async (client) => {
    const result = await client.query(
      `SELECT id, report_period, signatory_slot, signer_name, signer_role, report_digest, signed_at
         FROM public.erc_report_signoffs
        WHERE report_period = $1
        ORDER BY signed_at`,
      [reportPeriod],
    );
    return result.rows.map((raw) => {
      const row = SignoffRowSchema.parse(raw);
      return {
        id: row.id,
        reportPeriod: row.report_period,
        slot: row.signatory_slot,
        signerName: row.signer_name,
        signerRole: row.signer_role,
        reportDigest: row.report_digest,
        signedAt: row.signed_at.toISOString(),
      };
    });
  });
}

export async function createSignoff(input: {
  organizationId: string;
  reportPeriod: string;
  slot: SignatorySlot;
  signerUserId: string;
  signerName: string;
  signerRole: string;
  reportDigest: string;
  ipAddress: string;
}): Promise<SignoffRecord> {
  const record: SignoffRecord = {
    id: randomUUID(),
    reportPeriod: input.reportPeriod,
    slot: input.slot,
    signerName: input.signerName,
    signerRole: input.signerRole,
    reportDigest: input.reportDigest,
    signedAt: new Date().toISOString(),
  };

  if (!isDatabaseConfigured()) {
    const tenant = memoryTenant(input.organizationId);
    if (tenant.signoffs.some((s) => s.reportPeriod === input.reportPeriod && s.slot === input.slot)) {
      throw new DuplicateSignoffError();
    }
    tenant.signoffs.push(record);
    return record;
  }

  try {
    await withTenantTransaction(input.organizationId, async (client) => {
      await client.query(
        `INSERT INTO public.erc_report_signoffs
           (id, organization_id, report_period, signatory_slot, signer_user_id, signer_name, signer_role,
            report_digest, ip_address, signed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          record.id,
          input.organizationId,
          record.reportPeriod,
          record.slot,
          input.signerUserId,
          record.signerName,
          record.signerRole,
          record.reportDigest,
          input.ipAddress,
          record.signedAt,
        ],
      );
    });
  } catch (error: unknown) {
    if (isUniqueViolation(error)) {
      throw new DuplicateSignoffError();
    }
    throw error;
  }
  return record;
}

/* ------------------------------------------------------------------------------------------
 * Saved macro stress scenarios.
 * ---------------------------------------------------------------------------------------- */

const MacroRunRowSchema = z.object({
  id: z.string(),
  label: z.string(),
  params: z.record(z.string(), z.unknown()),
  safe_capex_ceiling_php: z.coerce.number(),
  capex_p10_php: z.coerce.number(),
  capex_p50_php: z.coerce.number(),
  capex_p90_php: z.coerce.number(),
  grid_alert_status: z.string(),
  pax_silica_draw_mw: z.coerce.number(),
  ilp_dispatch_advisory_mw: z.coerce.number(),
  engine_source: z.string(),
  created_by_name: z.string(),
  created_at: z.coerce.date(),
});

export async function listMacroRuns(
  organizationId: string,
  parseParams: (raw: unknown) => MacroStressRequest | null,
  limit = 20,
): Promise<MacroRunRecord[]> {
  if (!isDatabaseConfigured()) {
    return memoryTenant(organizationId).macroRuns.slice(-limit).reverse();
  }
  return withTenantTransaction(organizationId, async (client) => {
    const result = await client.query(
      `SELECT id, label, params, safe_capex_ceiling_php, capex_p10_php, capex_p50_php, capex_p90_php,
              grid_alert_status, pax_silica_draw_mw, ilp_dispatch_advisory_mw, engine_source,
              created_by_name, created_at
         FROM public.macro_stress_runs
        ORDER BY created_at DESC
        LIMIT $1`,
      [limit],
    );
    const runs: MacroRunRecord[] = [];
    for (const raw of result.rows) {
      const row = MacroRunRowSchema.parse(raw);
      const params = parseParams(row.params);
      if (params === null) {
        continue;
      }
      runs.push({
        id: row.id,
        label: row.label,
        params,
        safeCapexCeilingPhp: row.safe_capex_ceiling_php,
        capexP10Php: row.capex_p10_php,
        capexP50Php: row.capex_p50_php,
        capexP90Php: row.capex_p90_php,
        gridAlertStatus: row.grid_alert_status,
        paxSilicaDrawMw: row.pax_silica_draw_mw,
        ilpDispatchAdvisoryMw: row.ilp_dispatch_advisory_mw,
        engineSource: row.engine_source,
        createdByName: row.created_by_name,
        createdAt: row.created_at.toISOString(),
      });
    }
    return runs;
  });
}

export async function createMacroRun(input: {
  organizationId: string;
  label: string;
  params: MacroStressRequest;
  result: MacroStressResponse;
  createdBy: string;
  createdByName: string;
}): Promise<MacroRunRecord> {
  const record: MacroRunRecord = {
    id: randomUUID(),
    label: input.label,
    params: input.params,
    safeCapexCeilingPhp: input.result.safe_capex_ceiling_php,
    capexP10Php: input.result.capex_p10_php,
    capexP50Php: input.result.capex_p50_php,
    capexP90Php: input.result.capex_p90_php,
    gridAlertStatus: input.result.grid_alert_status,
    paxSilicaDrawMw: input.result.pax_silica_draw_mw,
    ilpDispatchAdvisoryMw: input.result.ilp_dispatch_advisory_mw,
    engineSource: input.result.engine_source ?? "ts-fallback",
    createdByName: input.createdByName,
    createdAt: new Date().toISOString(),
  };

  if (!isDatabaseConfigured()) {
    memoryTenant(input.organizationId).macroRuns.push(record);
    return record;
  }

  await withTenantTransaction(input.organizationId, async (client) => {
    await client.query(
      `INSERT INTO public.macro_stress_runs
         (id, organization_id, label, params, safe_capex_ceiling_php, capex_p10_php, capex_p50_php,
          capex_p90_php, grid_alert_status, pax_silica_draw_mw, ilp_dispatch_advisory_mw, engine_source,
          created_by, created_by_name, created_at)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
      [
        record.id,
        input.organizationId,
        record.label,
        JSON.stringify(record.params),
        record.safeCapexCeilingPhp,
        record.capexP10Php,
        record.capexP50Php,
        record.capexP90Php,
        record.gridAlertStatus,
        record.paxSilicaDrawMw,
        record.ilpDispatchAdvisoryMw,
        record.engineSource,
        input.createdBy,
        record.createdByName,
        record.createdAt,
      ],
    );
  });
  return record;
}

/* ------------------------------------------------------------------------------------------
 * Tranche gate decision log.
 * ---------------------------------------------------------------------------------------- */

const DecisionRowSchema = z.object({
  evaluation_id: z.string(),
  ec_code: z.string(),
  tranche_number: z.coerce.number(),
  milestone_name: z.string(),
  allocated_php: z.coerce.number(),
  data_confidence_score: z.coerce.number(),
  rolling_dsl_pct: z.coerce.number(),
  target_dsl_pct: z.coerce.number(),
  collection_efficiency_pct: z.coerce.number(),
  gate_status: z.enum(["RELEASED", "GATE_LOCKED"]),
  reasons: z.array(z.string()),
  scenario: z.enum(["LIVE", "SIMULATED"]),
  scenario_note: z.string().nullable(),
  decided_by_name: z.string(),
  created_at: z.coerce.date(),
});

export async function listGateEvaluations(
  organizationId: string,
  limitEvaluations = 10,
): Promise<GateEvaluationRecord[]> {
  if (!isDatabaseConfigured()) {
    return memoryTenant(organizationId).evaluations.slice(-limitEvaluations).reverse();
  }
  return withTenantTransaction(organizationId, async (client) => {
    const result = await client.query(
      `SELECT d.evaluation_id, d.ec_code, d.tranche_number, d.milestone_name, d.allocated_php,
              d.data_confidence_score, d.rolling_dsl_pct, d.target_dsl_pct, d.collection_efficiency_pct,
              d.gate_status, d.reasons, d.scenario, d.scenario_note, d.decided_by_name, d.created_at
         FROM public.tranche_gate_decisions d
         JOIN (
           SELECT evaluation_id, max(created_at) AS at
             FROM public.tranche_gate_decisions
            GROUP BY evaluation_id
            ORDER BY at DESC
            LIMIT $1
         ) recent ON recent.evaluation_id = d.evaluation_id
        ORDER BY recent.at DESC, d.ec_code, d.tranche_number`,
      [limitEvaluations],
    );
    const byId = new Map<string, GateEvaluationRecord>();
    for (const raw of result.rows) {
      const row = DecisionRowSchema.parse(raw);
      let evaluation = byId.get(row.evaluation_id);
      if (evaluation === undefined) {
        evaluation = {
          evaluationId: row.evaluation_id,
          scenario: row.scenario,
          scenarioNote: row.scenario_note,
          decidedByName: row.decided_by_name,
          createdAt: row.created_at.toISOString(),
          rows: [],
        };
        byId.set(row.evaluation_id, evaluation);
      }
      evaluation.rows.push({
        ecCode: row.ec_code,
        trancheNumber: row.tranche_number,
        milestoneName: row.milestone_name,
        allocatedPhp: row.allocated_php,
        dataConfidenceScore: row.data_confidence_score,
        rollingDslPct: row.rolling_dsl_pct,
        targetDslPct: row.target_dsl_pct,
        collectionEfficiencyPct: row.collection_efficiency_pct,
        gateStatus: row.gate_status,
        reasons: row.reasons,
      });
    }
    return Array.from(byId.values());
  });
}

export async function recordGateEvaluation(input: {
  organizationId: string;
  tranches: EvaluatedTranche[];
  scenario: "LIVE" | "SIMULATED";
  scenarioNote: string | null;
  decidedBy: string;
  decidedByName: string;
}): Promise<GateEvaluationRecord> {
  const evaluation: GateEvaluationRecord = {
    evaluationId: randomUUID(),
    scenario: input.scenario,
    scenarioNote: input.scenarioNote,
    decidedByName: input.decidedByName,
    createdAt: new Date().toISOString(),
    rows: input.tranches.map((t) => ({
      ecCode: t.ecCode,
      trancheNumber: t.trancheNumber,
      milestoneName: t.milestoneName,
      allocatedPhp: t.allocatedPhp,
      dataConfidenceScore: t.effectiveConfidence,
      rollingDslPct: t.rolling3MoDslPct,
      targetDslPct: t.targetDslPct,
      collectionEfficiencyPct: t.effectiveCollection,
      gateStatus: t.gate.status,
      reasons: t.gate.reasons,
    })),
  };

  if (!isDatabaseConfigured()) {
    memoryTenant(input.organizationId).evaluations.push(evaluation);
    return evaluation;
  }

  await withTenantTransaction(input.organizationId, async (client) => {
    for (const row of evaluation.rows) {
      await client.query(
        `INSERT INTO public.tranche_gate_decisions
           (organization_id, evaluation_id, ec_code, tranche_number, milestone_name, allocated_php,
            data_confidence_score, rolling_dsl_pct, target_dsl_pct, collection_efficiency_pct,
            gate_status, reasons, scenario, scenario_note, decided_by, decided_by_name, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
        [
          input.organizationId,
          evaluation.evaluationId,
          row.ecCode,
          row.trancheNumber,
          row.milestoneName,
          row.allocatedPhp,
          row.dataConfidenceScore,
          row.rollingDslPct,
          row.targetDslPct,
          row.collectionEfficiencyPct,
          row.gateStatus,
          row.reasons,
          evaluation.scenario,
          evaluation.scenarioNote,
          input.decidedBy,
          evaluation.decidedByName,
          evaluation.createdAt,
        ],
      );
    }
  });
  return evaluation;
}
