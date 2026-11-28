import { z } from "zod";

export const FeederStatusSchema = z.enum(["nominal", "degraded", "isolated"]);

export const FeederNodeSchema = z.object({
  id: z.uuid(),
  organizationId: z.uuid(),
  feederCode: z.string().min(1).max(32),
  substationName: z.string().min(1).max(120),
  nominalKv: z.number().positive(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  status: FeederStatusSchema,
  updatedAt: z.string(),
});

export const RawMeteringRowSchema = z.object({
  accountNumber: z.string().trim().min(1).max(64),
  feederCode: z.string().trim().min(1).max(32),
  billingPeriod: z.string().trim().min(4).max(32),
  kwhConsumed: z.number().finite().nonnegative(),
  voltagePu: z.number().finite().gt(0).lte(2.0),
  powerFactor: z.number().finite().gte(0).lte(1.0),
});

export const HashedMeteringRecordSchema = z.object({
  accountHash: z.string().regex(/^[0-9a-f]{64}$/),
  feederCode: z.string().min(1).max(32),
  billingPeriod: z.string().min(4).max(32),
  kwhConsumed: z.number().finite().nonnegative(),
  voltagePu: z.number().finite().gt(0).lte(2.0),
  powerFactor: z.number().finite().gte(0).lte(1.0),
  anomalyZScore: z.number().finite().nonnegative(),
  isAnomalous: z.boolean(),
});

export const FeederRollupSchema = z.object({
  feederCode: z.string().min(1),
  recordCount: z.number().int().nonnegative(),
  totalKwh: z.number().nonnegative(),
  meanVoltagePu: z.number().positive(),
  meanPowerFactor: z.number().gte(0).lte(1),
  undervoltageCount: z.number().int().nonnegative(),
  lowPowerFactorCount: z.number().int().nonnegative(),
  anomalyCount: z.number().int().nonnegative(),
  status: FeederStatusSchema,
});

export const HashedAccountPreviewSchema = z.object({
  accountHashPrefix: z.string().regex(/^[0-9a-f]{16}$/),
  feederCode: z.string().min(1),
  billingPeriod: z.string().min(1),
  kwhConsumed: z.number().nonnegative(),
  voltagePu: z.number().positive(),
  powerFactor: z.number().gte(0).lte(1),
  anomalyZScore: z.number().nonnegative(),
  isAnomalous: z.boolean(),
});

export const CsvIngestSummarySchema = z.object({
  organizationId: z.uuid(),
  filename: z.string().min(1),
  byteSize: z.number().int().positive().max(10_485_760),
  rowCount: z.number().int().nonnegative(),
  sanitizedCellCount: z.number().int().nonnegative(),
  sha256Digest: z.string().regex(/^[0-9a-f]{64}$/),
  totalKwh: z.number().nonnegative(),
  meanVoltagePu: z.number().nonnegative(),
  undervoltageCount: z.number().int().nonnegative(),
  lowPowerFactorCount: z.number().int().nonnegative(),
  anomalyCount: z.number().int().nonnegative(),
  feeders: z.array(FeederRollupSchema),
  hashedPreviews: z.array(HashedAccountPreviewSchema),
});

export const HealthResponseSchema = z.object({
  service: z.literal("blackstart-web"),
  status: z.literal("ok"),
  posture: z.literal("read-only-air-gapped"),
  otWriteCommandsAllowed: z.literal(false),
  ra10173HashingEnabled: z.literal(true),
  maxCsvUploadBytes: z.literal(10_485_760),
  timestamp: z.string(),
});

export type FeederStatus = z.infer<typeof FeederStatusSchema>;
export type FeederNode = z.infer<typeof FeederNodeSchema>;
export type RawMeteringRow = z.infer<typeof RawMeteringRowSchema>;
export type HashedMeteringRecord = z.infer<typeof HashedMeteringRecordSchema>;
export type FeederRollup = z.infer<typeof FeederRollupSchema>;
export type HashedAccountPreview = z.infer<typeof HashedAccountPreviewSchema>;
export type CsvIngestSummary = z.infer<typeof CsvIngestSummarySchema>;
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
