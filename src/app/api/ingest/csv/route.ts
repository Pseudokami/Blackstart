import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_CSV_UPLOAD_BYTES, parseHardenedEcCsv } from "@/lib/csv-hardening";
import { computePayloadDigest, hashConsumerAccount } from "@/lib/privacy";
import {
  CsvIngestSummarySchema,
  HashedMeteringRecordSchema,
  type FeederRollup,
  type FeederStatus,
  type HashedMeteringRecord,
} from "@/lib/schemas";

const OrganizationIdSchema = z.uuid();

function deriveFeederStatus(
  undervoltageCount: number,
  lowPowerFactorCount: number,
  anomalyCount: number,
  totalRecords: number,
): FeederStatus {
  if (totalRecords === 0) {
    return "isolated";
  }
  const faultRatio = (undervoltageCount + anomalyCount) / totalRecords;
  if (faultRatio >= 0.4 || undervoltageCount >= 3) {
    return "isolated";
  }
  if (undervoltageCount > 0 || lowPowerFactorCount > 0 || anomalyCount > 0) {
    return "degraded";
  }
  return "nominal";
}

function buildFeederAnalytics(
  records: ReadonlyArray<{
    accountHash: string;
    feederCode: string;
    billingPeriod: string;
    kwhConsumed: number;
    voltagePu: number;
    powerFactor: number;
  }>,
): {
  hashedRecords: HashedMeteringRecord[];
  feeders: FeederRollup[];
  totalKwh: number;
  meanVoltagePu: number;
  undervoltageCount: number;
  lowPowerFactorCount: number;
  anomalyCount: number;
} {
  const count = records.length;
  const meanKwh =
    count > 0 ? records.reduce((acc, item) => acc + item.kwhConsumed, 0) / count : 0;
  const variance =
    count > 0
      ? records.reduce((acc, item) => {
          const diff = item.kwhConsumed - meanKwh;
          return acc + diff * diff;
        }, 0) / count
      : 0;
  const stdDev = Math.sqrt(variance);

  const hashedRecords: HashedMeteringRecord[] = records.map((record) => {
    const zScore =
      stdDev > 1e-9 ? Math.abs(record.kwhConsumed - meanKwh) / stdDev : 0;
    const roundedZ = Number(zScore.toFixed(4));
    return HashedMeteringRecordSchema.parse({
      accountHash: record.accountHash,
      feederCode: record.feederCode,
      billingPeriod: record.billingPeriod,
      kwhConsumed: record.kwhConsumed,
      voltagePu: record.voltagePu,
      powerFactor: record.powerFactor,
      anomalyZScore: roundedZ,
      isAnomalous: roundedZ >= 2.0,
    });
  });

  const grouped = new Map<string, HashedMeteringRecord[]>();
  for (const record of hashedRecords) {
    const existing = grouped.get(record.feederCode);
    if (existing !== undefined) {
      existing.push(record);
    } else {
      grouped.set(record.feederCode, [record]);
    }
  }

  const feeders: FeederRollup[] = [];
  for (const [feederCode, items] of grouped.entries()) {
    const feederCount = items.length;
    const feederKwh = items.reduce((acc, item) => acc + item.kwhConsumed, 0);
    const feederVoltage = items.reduce((acc, item) => acc + item.voltagePu, 0) / feederCount;
    const feederPf = items.reduce((acc, item) => acc + item.powerFactor, 0) / feederCount;
    const feederUndervoltage = items.filter((item) => item.voltagePu < 0.95).length;
    const feederLowPf = items.filter((item) => item.powerFactor < 0.85).length;
    const feederAnomalies = items.filter((item) => item.isAnomalous).length;

    feeders.push({
      feederCode,
      recordCount: feederCount,
      totalKwh: Number(feederKwh.toFixed(3)),
      meanVoltagePu: Number(feederVoltage.toFixed(4)),
      meanPowerFactor: Number(feederPf.toFixed(3)),
      undervoltageCount: feederUndervoltage,
      lowPowerFactorCount: feederLowPf,
      anomalyCount: feederAnomalies,
      status: deriveFeederStatus(
        feederUndervoltage,
        feederLowPf,
        feederAnomalies,
        feederCount,
      ),
    });
  }

  feeders.sort((a, b) => a.feederCode.localeCompare(b.feederCode));

  const totalKwh = hashedRecords.reduce((acc, item) => acc + item.kwhConsumed, 0);
  const meanVoltagePu =
    count > 0
      ? hashedRecords.reduce((acc, item) => acc + item.voltagePu, 0) / count
      : 0;
  const undervoltageCount = hashedRecords.filter((item) => item.voltagePu < 0.95).length;
  const lowPowerFactorCount = hashedRecords.filter((item) => item.powerFactor < 0.85).length;
  const anomalyCount = hashedRecords.filter((item) => item.isAnomalous).length;

  return {
    hashedRecords,
    feeders,
    totalKwh: Number(totalKwh.toFixed(3)),
    meanVoltagePu: Number(meanVoltagePu.toFixed(4)),
    undervoltageCount,
    lowPowerFactorCount,
    anomalyCount,
  };
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const contentLengthHeader = request.headers.get("content-length");
    if (contentLengthHeader !== null) {
      const contentLength = Number(contentLengthHeader);
      if (Number.isFinite(contentLength) && contentLength > MAX_CSV_UPLOAD_BYTES + 4096) {
        return NextResponse.json(
          { error: "Upload exceeds the 10 MB telemetry cap." },
          { status: 413 },
        );
      }
    }

    const formData = await request.formData();
    const rawFile = formData.get("file");
    const rawOrgId = formData.get("organizationId");

    if (!(rawFile instanceof File)) {
      return NextResponse.json(
        { error: "A CSV file field named 'file' is required." },
        { status: 400 },
      );
    }

    const orgValidation = OrganizationIdSchema.safeParse(
      typeof rawOrgId === "string" ? rawOrgId : "",
    );
    if (!orgValidation.success) {
      return NextResponse.json(
        { error: "A valid UUID 'organizationId' is required for tenant isolation." },
        { status: 400 },
      );
    }

    if (rawFile.size <= 0) {
      return NextResponse.json(
        { error: "Uploaded CSV file is empty." },
        { status: 400 },
      );
    }

    if (rawFile.size > MAX_CSV_UPLOAD_BYTES) {
      return NextResponse.json(
        {
          error: `CSV file size (${rawFile.size} bytes) exceeds the 10 MB (${MAX_CSV_UPLOAD_BYTES} bytes) cap.`,
        },
        { status: 413 },
      );
    }

    const arrayBuffer = await rawFile.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const sha256Digest = computePayloadDigest(bytes);
    const csvText = new TextDecoder("utf-8").decode(bytes);

    const { rows, sanitizedCellCount } = parseHardenedEcCsv(csvText);
    const organizationId = orgValidation.data;

    // RA 10173: immediately irreversibly hash consumer account numbers before downstream analytics
    const hashedInputs = rows.map((row) => ({
      accountHash: hashConsumerAccount(row.accountNumber, organizationId),
      feederCode: row.feederCode,
      billingPeriod: row.billingPeriod,
      kwhConsumed: row.kwhConsumed,
      voltagePu: row.voltagePu,
      powerFactor: row.powerFactor,
    }));

    const analytics = buildFeederAnalytics(hashedInputs);

    const summary = CsvIngestSummarySchema.parse({
      organizationId,
      filename: rawFile.name.slice(0, 128),
      byteSize: rawFile.size,
      rowCount: analytics.hashedRecords.length,
      sanitizedCellCount,
      sha256Digest,
      totalKwh: analytics.totalKwh,
      meanVoltagePu: analytics.meanVoltagePu,
      undervoltageCount: analytics.undervoltageCount,
      lowPowerFactorCount: analytics.lowPowerFactorCount,
      anomalyCount: analytics.anomalyCount,
      feeders: analytics.feeders,
      hashedPreviews: analytics.hashedRecords.slice(0, 12).map((record) => ({
        accountHashPrefix: record.accountHash.slice(0, 16),
        feederCode: record.feederCode,
        billingPeriod: record.billingPeriod,
        kwhConsumed: record.kwhConsumed,
        voltagePu: record.voltagePu,
        powerFactor: record.powerFactor,
        anomalyZScore: record.anomalyZScore,
        isAnomalous: record.isAnomalous,
      })),
    });

    return NextResponse.json(summary, { status: 200 });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Failed to parse EC CSV batch.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
