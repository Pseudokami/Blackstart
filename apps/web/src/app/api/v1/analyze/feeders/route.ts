import { NextResponse } from "next/server";
import { z } from "zod";
import { hasCapability } from "@/lib/access";
import { verifyCsrfAndOrigin } from "@/lib/auth";
import { disaggregateFeedersFallback, parseHardenedEcCsv } from "@/lib/domain-engines";
import { getServerEnv } from "@/lib/env";
import { ERC_CAP_CLUSTER_3_PCT, MAX_CSV_UPLOAD_BYTES } from "@/lib/ph-format";
import { PARTNER_ECS, type ElectricCooperativeProfile } from "@/lib/ph-grid-data";
import { recordAuditEvent, saveIngestBatch } from "@/lib/persistence";
import { computePayloadDigest, hashConsumerAccount } from "@/lib/privacy";
import { consumeRateLimit, getClientIp } from "@/lib/rate-limit";
import { requireApiSession } from "@/lib/session-guard";
import {
  FeederAnalysisResponseSchema,
  FeederTelemetryInputSchema,
  type FeederTelemetryInput,
  type HashedMeteringRecord,
} from "@/lib/schemas";

const JsonFeederBatchSchema = z.object({
  data_confidence_score: z.number().min(0).max(100).default(96.8),
  contracted_target_dsl_pct: z.number().positive().max(30).default(12.5),
  feeders: z.array(FeederTelemetryInputSchema).min(1).max(500),
});

const PORTFOLIO_AVG_BLENDED_COST_PHP_KWH = Number(
  (PARTNER_ECS.reduce((acc, ec) => acc + ec.blendedCostPhpKwh, 0) / PARTNER_ECS.length).toFixed(4),
);

/** Match a feeder code such as "SORECO-II-FDR-03" or "SORECO-FDR-01" to its partner EC. */
function resolvePartnerEc(feederCode: string): ElectricCooperativeProfile | undefined {
  const normalized = feederCode.trim().toUpperCase();
  return (
    PARTNER_ECS.find((ec) => normalized.startsWith(`${ec.ecCode}-`)) ??
    PARTNER_ECS.find((ec) => normalized.startsWith(`${ec.ecCode.split("-")[0] ?? ec.ecCode}-`))
  );
}

async function callFastApiOrFallback(payload: {
  organization_id: string;
  data_confidence_score: number;
  contracted_target_dsl_pct: number;
  feeders: FeederTelemetryInput[];
  hashed_accounts: HashedMeteringRecord[];
}) {
  const env = getServerEnv();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2000);

  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (env.BLACKSTART_INTERNAL_API_KEY !== undefined) {
      headers["x-blackstart-internal-key"] = env.BLACKSTART_INTERNAL_API_KEY;
    }

    const response = await fetch(`${env.ANALYTICS_SERVICE_URL}/analyze/feeders`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (response.ok) {
      const json: unknown = await response.json();
      const validated = FeederAnalysisResponseSchema.safeParse(json);
      if (validated.success) {
        return { ...validated.data, engine_source: "fastapi-ml" as const };
      }
    }
  } catch {
    // Deterministic TypeScript disaggregation fallback
  } finally {
    clearTimeout(timeout);
  }

  return disaggregateFeedersFallback(
    payload.organization_id,
    payload.feeders,
    payload.data_confidence_score,
    payload.contracted_target_dsl_pct,
    payload.hashed_accounts.length,
  );
}

export async function POST(request: Request): Promise<NextResponse> {
  const guard = await requireApiSession("feeders.view");
  if (!guard.ok) {
    return guard.response;
  }
  const session = guard.session;

  const csrf = await verifyCsrfAndOrigin(request, { requireCsrfToken: true });
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.reason }, { status: 403 });
  }

  const rate = await consumeRateLimit(`feeders:${session.sub}:${getClientIp(request)}`, 40, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Feeder analysis rate limit exceeded." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  try {
    const contentType = request.headers.get("content-type") ?? "";
    const organizationId = session.organizationId;

    if (contentType.includes("multipart/form-data")) {
      if (!hasCapability(session, "feeders.upload")) {
        return NextResponse.json(
          { error: `Your role (${session.role}) can't upload cooperative CSV batches.` },
          { status: 403 },
        );
      }

      const formData = await request.formData();
      const file = formData.get("file");

      if (!(file instanceof File)) {
        return NextResponse.json({ error: "CSV file field 'file' is required." }, { status: 400 });
      }
      if (file.size <= 0) {
        return NextResponse.json({ error: "Uploaded CSV file is empty." }, { status: 400 });
      }
      if (file.size > MAX_CSV_UPLOAD_BYTES) {
        return NextResponse.json(
          { error: `CSV exceeds 10 MB cap (${file.size} bytes).` },
          { status: 413 },
        );
      }

      const fileBytes = new Uint8Array(await file.arrayBuffer());
      const csvText = new TextDecoder("utf-8").decode(fileBytes);
      const parsedCsv = parseHardenedEcCsv(csvText);

      const hashedAccounts: HashedMeteringRecord[] = [];
      const feederMap = new Map<string, FeederTelemetryInput>();

      for (const row of parsedCsv.rows) {
        const accountHash = hashConsumerAccount(row.accountNumber, organizationId);
        const ecProfile = resolvePartnerEc(row.feederCode);
        const ecCode = ecProfile?.ecCode ?? "UNMAPPED";
        // Unmapped feeders are judged against the strictest ERC cap (Cluster 3) and the
        // portfolio's average blended cost, so an unknown EC is never under-reported.
        const ercCapPct = ecProfile?.ercCapPct ?? ERC_CAP_CLUSTER_3_PCT;
        const costPhp = ecProfile?.blendedCostPhpKwh ?? PORTFOLIO_AVG_BLENDED_COST_PHP_KWH;

        hashedAccounts.push({
          account_hash: accountHash,
          feeder_code: row.feederCode,
          billing_period: row.billingPeriod,
          kwh_consumed: row.energyBilledKwh,
          voltage_pu: row.avgVoltagePu,
          power_factor: row.avgPowerFactor,
        });

        feederMap.set(row.feederCode, {
          feeder_code: row.feederCode,
          ec_code: ecCode,
          erc_cap_pct: ercCapPct,
          energy_purchased_kwh: row.energyPurchasedKwh,
          energy_billed_kwh: row.energyBilledKwh,
          avg_voltage_pu: row.avgVoltagePu,
          avg_power_factor: row.avgPowerFactor,
          transformer_load_pct: row.transformerLoadPct,
          blended_cost_php_kwh: costPhp,
        });
      }

      const analysis = await callFastApiOrFallback({
        organization_id: organizationId,
        data_confidence_score: parsedCsv.dataConfidenceScore,
        contracted_target_dsl_pct: 12.5,
        feeders: Array.from(feederMap.values()),
        hashed_accounts: hashedAccounts,
      });

      const responsePayload = FeederAnalysisResponseSchema.parse({
        ...analysis,
        sanitized_cell_count: parsedCsv.sanitizedCellCount,
        hashed_account_previews: hashedAccounts.slice(0, 12).map((h) => h.account_hash.slice(0, 16)),
        mapped_columns: parsedCsv.mappedColumns,
      });

      // Persist the batch and its hashed records (RA 10173: no raw account numbers are stored).
      const stored = await saveIngestBatch({
        organizationId,
        filename: file.name || "upload.csv",
        byteSize: file.size,
        sanitizedCellCount: parsedCsv.sanitizedCellCount,
        dataConfidenceScore: parsedCsv.dataConfidenceScore,
        sha256Digest: computePayloadDigest(fileBytes),
        records: hashedAccounts,
      });
      await recordAuditEvent({
        organizationId,
        actorUserId: session.sub,
        eventType: "ingest.csv",
        ipAddress: getClientIp(request),
      });

      return NextResponse.json(
        {
          ...responsePayload,
          storage: stored.stored ? "postgres" : "memory",
          ingest_batch_id: stored.batchId,
          stored_record_count: stored.recordCount,
        },
        { status: 200 },
      );
    }

    const rawBody: unknown = await request.json();
    const parsedBatch = JsonFeederBatchSchema.safeParse(rawBody);
    if (!parsedBatch.success) {
      return NextResponse.json(
        { error: "Invalid feeder analysis payload.", issues: parsedBatch.error.issues },
        { status: 400 },
      );
    }

    const result = await callFastApiOrFallback({
      organization_id: organizationId,
      data_confidence_score: parsedBatch.data.data_confidence_score,
      contracted_target_dsl_pct: parsedBatch.data.contracted_target_dsl_pct,
      feeders: parsedBatch.data.feeders,
      hashed_accounts: [],
    });

    return NextResponse.json(FeederAnalysisResponseSchema.parse(result), { status: 200 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Feeder analysis failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
