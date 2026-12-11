import { z } from "zod";
import { isDatabaseConfigured, withTenantTransaction } from "@/lib/db";
import type { FieldInspectionPayload, HashedMeteringRecord } from "@/lib/schemas";

/**
 * Tenant-scoped writes for audit events, CSV ingest batches and field inspections.
 * Each function is a no-op (returning `stored: false`) when no database is configured.
 */

export type AuditEventType =
  | "auth.login.success"
  | "auth.login.failure"
  | "auth.signup"
  | "auth.logout"
  | "ingest.csv"
  | "field.sync"
  | "erc.signoff"
  | "macro.scenario.save"
  | "tranche.evaluation.record"
  | "org.create"
  | "auth.email.verify"
  | "auth.email.verification_sent"
  | "auth.password_reset.request"
  | "auth.password_reset.complete"
  | "member.invite"
  | "member.invite.accept"
  | "member.invite.revoke"
  | "member.update"
  | "member.reset_link";

/** Append a security audit event. Never throws: auditing must not break the request. */
export async function recordAuditEvent(input: {
  organizationId: string;
  actorUserId: string | null;
  eventType: AuditEventType;
  ipAddress: string;
}): Promise<void> {
  if (!isDatabaseConfigured()) {
    return;
  }
  try {
    await withTenantTransaction(input.organizationId, async (client) => {
      await client.query(
        `INSERT INTO public.security_audit_logs (organization_id, actor_user_id, event_type, ip_address)
         VALUES ($1, $2, $3, $4)`,
        [input.organizationId, input.actorUserId, input.eventType, input.ipAddress],
      );
    });
  } catch {
    // Swallowed by design; the primary action already succeeded or failed on its own.
  }
}

export interface IngestBatchResult {
  stored: boolean;
  batchId: string | null;
  recordCount: number;
}

const BatchIdRowSchema = z.object({ id: z.string() });

/** Persist one CSV ingest batch and its hashed (RA 10173) metering records. */
export async function saveIngestBatch(input: {
  organizationId: string;
  filename: string;
  byteSize: number;
  sanitizedCellCount: number;
  dataConfidenceScore: number;
  sha256Digest: string;
  records: HashedMeteringRecord[];
}): Promise<IngestBatchResult> {
  if (!isDatabaseConfigured()) {
    return { stored: false, batchId: null, recordCount: 0 };
  }

  return withTenantTransaction(input.organizationId, async (client) => {
    const batch = await client.query(
      `INSERT INTO public.telemetry_ingest_batches
         (organization_id, filename, byte_size, row_count, sanitized_cell_count, data_confidence_score, sha256_digest)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [
        input.organizationId,
        input.filename.slice(0, 200),
        input.byteSize,
        input.records.length,
        input.sanitizedCellCount,
        Math.max(0, Math.min(100, input.dataConfidenceScore)),
        input.sha256Digest,
      ],
    );
    const batchId = BatchIdRowSchema.parse(batch.rows[0]).id;

    // Insert records in chunks with one parameterized statement per chunk.
    const CHUNK = 500;
    for (let start = 0; start < input.records.length; start += CHUNK) {
      const chunk = input.records.slice(start, start + CHUNK);
      const values: Array<string | number> = [];
      const tuples = chunk.map((rec, i) => {
        const base = i * 8;
        values.push(
          input.organizationId,
          batchId,
          rec.account_hash,
          rec.feeder_code.slice(0, 80),
          rec.billing_period.slice(0, 20),
          Math.max(0, rec.kwh_consumed),
          Math.min(2, Math.max(0.0001, rec.voltage_pu)),
          Math.min(1, Math.max(0, rec.power_factor)),
        );
        return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8})`;
      });
      await client.query(
        `INSERT INTO public.consumer_metering_records
           (organization_id, batch_id, account_hash, feeder_code, billing_period, kwh_consumed, voltage_pu, power_factor)
         VALUES ${tuples.join(", ")}`,
        values,
      );
    }

    return { stored: true, batchId, recordCount: input.records.length };
  });
}

export interface FieldSyncResult {
  stored: boolean;
  insertedCount: number;
}

/** Persist field inspections idempotently: re-sent ids are ignored (ON CONFLICT DO NOTHING). */
export async function saveFieldInspections(
  organizationId: string,
  inspections: FieldInspectionPayload[],
): Promise<FieldSyncResult> {
  if (!isDatabaseConfigured()) {
    return { stored: false, insertedCount: 0 };
  }

  return withTenantTransaction(organizationId, async (client) => {
    let inserted = 0;
    for (const item of inspections) {
      const result = await client.query(
        `INSERT INTO public.field_inspections
           (id, organization_id, feeder_code, pole_tag, anomaly_category, latitude, longitude, notes, captured_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (id) DO NOTHING`,
        [
          item.id,
          organizationId,
          item.feeder_code,
          item.pole_tag,
          item.anomaly_category,
          item.latitude,
          item.longitude,
          item.notes,
          item.captured_at,
        ],
      );
      inserted += result.rowCount ?? 0;
    }
    return { stored: true, insertedCount: inserted };
  });
}

const CountsRowSchema = z.object({
  users: z.coerce.number(),
  feeders: z.coerce.number(),
  ingest_batches: z.coerce.number(),
  metering_records: z.coerce.number(),
  field_inspections: z.coerce.number(),
  audit_events: z.coerce.number(),
});

export type DatabaseStatus =
  | { mode: "memory" }
  | { mode: "postgres"; connected: true; latencyMs: number; counts: z.infer<typeof CountsRowSchema> }
  | { mode: "postgres"; connected: false; error: string };

/** Row counts visible to one tenant, used by the health check and the dashboard badge. */
export async function getDatabaseStatus(organizationId: string): Promise<DatabaseStatus> {
  if (!isDatabaseConfigured()) {
    return { mode: "memory" };
  }
  const started = Date.now();
  try {
    const counts = await withTenantTransaction(organizationId, async (client) => {
      const result = await client.query(
        `SELECT
           (SELECT count(*) FROM public.users) AS users,
           (SELECT count(*) FROM public.feeders) AS feeders,
           (SELECT count(*) FROM public.telemetry_ingest_batches) AS ingest_batches,
           (SELECT count(*) FROM public.consumer_metering_records) AS metering_records,
           (SELECT count(*) FROM public.field_inspections) AS field_inspections,
           (SELECT count(*) FROM public.security_audit_logs) AS audit_events`,
      );
      return CountsRowSchema.parse(result.rows[0]);
    });
    return { mode: "postgres", connected: true, latencyMs: Date.now() - started, counts };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "unknown error";
    // Never leak connection strings: report only the error class of message.
    return { mode: "postgres", connected: false, error: message.replace(/postgres(ql)?:\/\/\S+/gi, "[redacted]") };
  }
}
