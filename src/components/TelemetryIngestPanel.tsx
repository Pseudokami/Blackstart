"use client";

import { useId, useState, type FormEvent } from "react";
import { CsvIngestSummarySchema, type CsvIngestSummary } from "@/lib/schemas";

const DEFAULT_EC_ORG_ID = "3f2504e0-4f89-11d3-9a0c-0305e82c3301";
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const SAMPLE_EC_CSV = [
  "account_number,feeder_code,billing_period,kwh_consumed,voltage_pu,power_factor",
  "=HYPERLINK(\"http://evil.example\",\"PH-EC-10042\"),FDR-01-NORTE,2026-11,245.5,0.985,0.94",
  "+PH-EC-10043,FDR-01-NORTE,2026-11,260.2,0.978,0.92",
  "-PH-EC-10044,FDR-01-NORTE,2026-11,218.0,0.991,0.95",
  "@PH-EC-10045,FDR-02-SUR,2026-11,310.4,0.921,0.81",
  "PH-EC-10046,FDR-02-SUR,2026-11,295.0,0.938,0.83",
  "PH-EC-10047,FDR-03-POBLACION,2026-11,1820.6,0.962,0.89",
  "PH-EC-10048,FDR-03-POBLACION,2026-11,234.1,0.988,0.96",
  "PH-EC-10049,FDR-03-POBLACION,2026-11,240.8,0.984,0.95",
  "PH-EC-10050,FDR-01-NORTE,2026-11,252.0,0.989,0.93",
].join("\n");

export function TelemetryIngestPanel() {
  const headingId = useId();
  const orgInputId = useId();
  const orgHelpId = useId();
  const fileInputId = useId();
  const fileHelpId = useId();

  const [organizationId, setOrganizationId] = useState(DEFAULT_EC_ORG_ID);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [summary, setSummary] = useState<CsvIngestSummary | null>(null);

  async function dispatchCsvFile(file: File): Promise<void> {
    if (file.size > MAX_UPLOAD_BYTES) {
      setErrorMessage(
        `File exceeds the 10 MB telemetry cap (${file.size.toLocaleString()} bytes).`,
      );
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("organizationId", organizationId.trim());

      const response = await fetch("/api/ingest/csv", {
        method: "POST",
        body: formData,
      });

      const jsonBody: unknown = await response.json();
      if (!response.ok) {
        const errObj = jsonBody as { error?: unknown };
        const message =
          typeof errObj.error === "string"
            ? errObj.error
            : `Ingest failed with status ${response.status}.`;
        setErrorMessage(message);
        return;
      }

      const parsed = CsvIngestSummarySchema.safeParse(jsonBody);
      if (!parsed.success) {
        setErrorMessage("Server returned a malformed telemetry summary payload.");
        return;
      }

      setSummary(parsed.data);
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error ? error.message : "Network error during CSV ingestion.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (selectedFile === null) {
      setErrorMessage("Select an Electric Cooperative CSV file or run the sample batch.");
      return;
    }
    await dispatchCsvFile(selectedFile);
  }

  async function handleRunSampleBatch(): Promise<void> {
    const sampleFile = new File([SAMPLE_EC_CSV], "ec-cooperative-sample.csv", {
      type: "text/csv",
    });
    await dispatchCsvFile(sampleFile);
  }

  return (
    <section
      aria-labelledby={headingId}
      className="rounded-xl border border-border-grid bg-surface p-5 sm:p-6"
    >
      <div className="flex flex-col justify-between gap-3 border-b border-border-grid pb-4 sm:flex-row sm:items-center">
        <div>
          <h2 id={headingId} className="text-lg font-semibold text-text-primary">
            Hardened EC Metering CSV Ingest
          </h2>
          <p className="mt-1 text-sm text-text-muted">
            Strips leading formula-injection triggers (<code>=</code>, <code>+</code>,{" "}
            <code>-</code>, <code>@</code>), enforces a 10 MB cap, and hashes consumer accounts
            under RA 10173 before analytics.
          </p>
        </div>
        <span className="inline-flex w-fit items-center rounded-md border border-nominal/40 bg-nominal/10 px-2.5 py-1 font-mono text-xs text-nominal">
          SHA-256 TENANT SALTED
        </span>
      </div>

      <form
        method="POST"
        action="/api/ingest/csv"
        aria-labelledby={headingId}
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
        className="mt-5 grid gap-5 lg:grid-cols-12"
      >
        <div className="flex flex-col gap-1.5 lg:col-span-5">
          <label
            htmlFor={orgInputId}
            className="text-sm font-medium text-text-primary"
          >
            Tenant Organization UUID <span aria-hidden="true">*</span>
          </label>
          <input
            id={orgInputId}
            name="organizationId"
            type="text"
            required
            value={organizationId}
            onChange={(event) => {
              setOrganizationId(event.target.value);
              if (errorMessage !== null) {
                setErrorMessage(null);
              }
            }}
            aria-describedby={orgHelpId}
            aria-invalid={errorMessage !== null ? "true" : undefined}
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            className="min-h-12 rounded-lg border border-border-grid bg-obsidian px-3.5 py-2.5 font-mono text-sm text-text-primary"
          />
          <span id={orgHelpId} className="text-xs text-text-muted">
            Scoped to PostgreSQL RLS <code>jwt_organization_id()</code> claims.
          </span>
        </div>

        <div className="flex flex-col gap-1.5 lg:col-span-7">
          <label
            htmlFor={fileInputId}
            className="text-sm font-medium text-text-primary"
          >
            Electric Cooperative Metering CSV (Max 10 MB)
          </label>
          <input
            id={fileInputId}
            name="file"
            type="file"
            accept=".csv,text/csv"
            aria-describedby={fileHelpId}
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null;
              setSelectedFile(file);
              if (errorMessage !== null) {
                setErrorMessage(null);
              }
            }}
            className="min-h-12 w-full rounded-lg border border-border-grid bg-obsidian px-3.5 py-2.5 text-sm text-text-primary file:mr-4 file:rounded-md file:border-0 file:bg-surface-elevated file:px-3 file:py-1.5 file:font-mono file:text-xs file:text-grid-cyan hover:file:bg-grid-cyan/20"
          />
          <span id={fileHelpId} className="text-xs text-text-muted">
            Required columns: <code>account_number</code>, <code>feeder_code</code>,{" "}
            <code>billing_period</code>, <code>kwh_consumed</code>, <code>voltage_pu</code>,{" "}
            <code>power_factor</code>.
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 lg:col-span-12">
          <button
            type="submit"
            disabled={submitting}
            className="min-h-12 rounded-lg bg-grid-cyan px-5 py-2.5 text-sm font-semibold text-obsidian transition-colors hover:bg-grid-cyan/90 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "Sanitizing & Hashing..." : "Upload & Analyze CSV"}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              void handleRunSampleBatch();
            }}
            className="min-h-12 rounded-lg border border-amber-signal/50 bg-amber-signal/10 px-4 py-2.5 font-mono text-xs font-semibold text-amber-signal transition-colors hover:bg-amber-signal/20 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Run Sample EC Batch (with Formula Injection Probes)
          </button>
        </div>
      </form>

      <div role="status" aria-live="polite" className="mt-5">
        {errorMessage !== null && (
          <div className="rounded-lg border border-fault/50 bg-fault/10 px-4 py-3 text-sm text-fault">
            {errorMessage}
          </div>
        )}

        {summary !== null && (
          <div className="space-y-4 rounded-lg border border-border-grid bg-obsidian/80 p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-md border border-border-grid bg-surface p-3">
                <div className="font-mono text-xs text-text-muted">ROWS INGESTED</div>
                <div className="mt-1 font-mono text-lg font-semibold text-text-primary">
                  {summary.rowCount}
                </div>
              </div>
              <div className="rounded-md border border-amber-signal/40 bg-amber-signal/10 p-3">
                <div className="font-mono text-xs text-amber-signal">CELLS SANITIZED</div>
                <div className="mt-1 font-mono text-lg font-semibold text-amber-signal">
                  {summary.sanitizedCellCount}
                </div>
              </div>
              <div className="rounded-md border border-border-grid bg-surface p-3">
                <div className="font-mono text-xs text-text-muted">TOTAL LOAD (KWH)</div>
                <div className="mt-1 font-mono text-lg font-semibold text-grid-cyan">
                  {summary.totalKwh.toLocaleString()}
                </div>
              </div>
              <div className="rounded-md border border-border-grid bg-surface p-3">
                <div className="font-mono text-xs text-text-muted">UNDERVOLTAGE (&lt;0.95)</div>
                <div className="mt-1 font-mono text-lg font-semibold text-text-primary">
                  {summary.undervoltageCount}
                </div>
              </div>
              <div className="rounded-md border border-border-grid bg-surface p-3">
                <div className="font-mono text-xs text-text-muted">LOAD ANOMALIES</div>
                <div className="mt-1 font-mono text-lg font-semibold text-text-primary">
                  {summary.anomalyCount}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left font-mono text-xs">
                <thead>
                  <tr className="border-b border-border-grid text-text-muted">
                    <th className="py-2 pr-4">FEEDER</th>
                    <th className="py-2 pr-4">RECORDS</th>
                    <th className="py-2 pr-4">TOTAL KWH</th>
                    <th className="py-2 pr-4">MEAN V (P.U.)</th>
                    <th className="py-2 pr-4">MEAN PF</th>
                    <th className="py-2">STATUS</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.feeders.map((feeder) => (
                    <tr
                      key={feeder.feederCode}
                      className="border-b border-border-grid/60 text-text-primary"
                    >
                      <td className="py-2 pr-4 font-semibold">{feeder.feederCode}</td>
                      <td className="py-2 pr-4">{feeder.recordCount}</td>
                      <td className="py-2 pr-4">{feeder.totalKwh.toFixed(1)}</td>
                      <td className="py-2 pr-4">{feeder.meanVoltagePu.toFixed(4)}</td>
                      <td className="py-2 pr-4">{feeder.meanPowerFactor.toFixed(3)}</td>
                      <td className="py-2">
                        <span
                          className={
                            feeder.status === "nominal"
                              ? "text-nominal"
                              : feeder.status === "degraded"
                                ? "text-amber-signal"
                                : "text-fault"
                          }
                        >
                          {feeder.status.toUpperCase()}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <div className="mb-2 font-mono text-xs text-text-muted">
                RA 10173 SHA-256 PSEUDONYMIZED ACCOUNT PREVIEW (RAW ACCOUNT NUMBERS REDACTED)
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {summary.hashedPreviews.map((item) => (
                  <div
                    key={`${item.accountHashPrefix}-${item.feederCode}`}
                    className="flex items-center justify-between rounded border border-border-grid bg-surface px-3 py-2 font-mono text-xs"
                  >
                    <span className="text-grid-cyan">{item.accountHashPrefix}…</span>
                    <span className="text-text-muted">{item.feederCode}</span>
                    <span className="text-text-primary">{item.kwhConsumed} kWh</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
