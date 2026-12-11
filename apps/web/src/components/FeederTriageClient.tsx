"use client";

import { useEffect, useId, useState, type DragEvent, type FormEvent } from "react";
import { Download, FileSpreadsheet, Lock, ShieldCheck, Upload } from "lucide-react";
import { FeederBleedMap } from "@/components/FeederBleedMap";
import { getCsrfHeaders } from "@/lib/csrf-client";
import { disaggregateFeedersFallback } from "@/lib/domain-engines";
import { DEFAULT_ORGANIZATION_ID, formatPHP, MAX_CSV_UPLOAD_BYTES } from "@/lib/ph-format";
import { PORTFOLIO_FEEDERS_45, SAMPLE_MESSY_EC_CSV } from "@/lib/ph-grid-data";
import { FeederAnalysisResponseSchema, type FeederAnalysisResponse } from "@/lib/schemas";

export function FeederTriageClient() {
  const headingId = useId();
  const fileInputId = useId();
  const fileHelpId = useId();
  const tableCaptionId = useId();

  const [analysis, setAnalysis] = useState<FeederAnalysisResponse>(() =>
    disaggregateFeedersFallback(DEFAULT_ORGANIZATION_ID, PORTFOLIO_FEEDERS_45, 95.4, 12.5, 0),
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      try {
        const res = await fetch("/api/v1/analyze/feeders", {
          method: "POST",
          headers: getCsrfHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({
            organization_id: DEFAULT_ORGANIZATION_ID,
            data_confidence_score: 95.4,
            contracted_target_dsl_pct: 12.5,
            feeders: PORTFOLIO_FEEDERS_45,
          }),
        });
        if (!res.ok || !active) {
          return;
        }
        const json: unknown = await res.json();
        const parsed = FeederAnalysisResponseSchema.safeParse(json);
        if (parsed.success && active) {
          setAnalysis(parsed.data);
        }
      } catch {
        // Keep deterministic fallback
      }
    };
    void loadInitial();
    return () => {
      active = false;
    };
  }, []);

  async function uploadCsvFile(file: File): Promise<void> {
    if (file.size > MAX_CSV_UPLOAD_BYTES) {
      setErrorMessage(`CSV exceeds 10 MB cap (${file.size.toLocaleString()} bytes).`);
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("organizationId", DEFAULT_ORGANIZATION_ID);

      const res = await fetch("/api/v1/analyze/feeders", {
        method: "POST",
        headers: getCsrfHeaders(),
        body: formData,
      });

      const json: unknown = await res.json();
      if (!res.ok) {
        const err = json as { error?: unknown };
        setErrorMessage(typeof err.error === "string" ? err.error : "CSV ingestion failed.");
        return;
      }

      const parsed = FeederAnalysisResponseSchema.safeParse(json);
      if (!parsed.success) {
        setErrorMessage("Malformed response from feeder analysis endpoint.");
        return;
      }
      setAnalysis(parsed.data);
    } catch (error: unknown) {
      setErrorMessage(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleDownloadTemplate(): void {
    const blob = new Blob([SAMPLE_MESSY_EC_CSV], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "blackstart-ec-feeder-template.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (selectedFile === null) {
      setErrorMessage("Select or drop an EC CSV sheet, or run the sample messy EC batch.");
      return;
    }
    await uploadCsvFile(selectedFile);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>): void {
    event.preventDefault();
    setIsDragging(false);
    const dropped = event.dataTransfer.files[0];
    if (dropped !== undefined) {
      setSelectedFile(dropped);
      void uploadCsvFile(dropped);
    }
  }

  return (
    <section aria-labelledby={headingId} className="space-y-6">
      <div className="module-header flex flex-col justify-between gap-4 border-b border-[rgba(200,192,176,0.14)] pb-6 sm:flex-row sm:items-center">
        <div>
          <span className="font-mono text-[11px] tracking-[0.2em] text-accent">
            MODULE C · RURAL EC FEEDER LOSS-TRIAGE &amp; CSV ETL
          </span>
          <h1 id={headingId} className="mt-3 font-display text-4xl font-medium leading-tight text-text-primary">
            Isolation Forest Disaggregation &amp; ERC Cap Bleed Triage
          </h1>
          <p className="mt-1 text-sm text-text-muted">
            Separates Technical Overload from Non-Technical Pilferage, hardens messy EC CSV sheets,
            and proves RA 10173 SHA-256 consumer pseudonymization.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadTemplate}
          className="inline-flex items-center gap-2 border border-[rgba(200,192,176,0.22)] bg-surface px-4 py-2 font-mono text-xs text-accent hover:bg-surface-elevated"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Download Sample EC CSV</span>
        </button>
      </div>

      {/* Legacy Cooperative ETL Uploader */}
      <form
        method="POST"
        action="/api/v1/analyze/feeders"
        onSubmit={(e) => {
          void handleSubmit(e);
        }}
        className="border border-[rgba(200,192,176,0.14)] bg-surface/90 p-5"
      >
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center  border-2 border-dashed p-6 text-center transition-colors ${
            isDragging
              ? "border-accent bg-accent/10"
              : "border-[rgba(200,192,176,0.22)] bg-obsidian/70"
          }`}
        >
          <Upload className="h-6 w-6 text-accent" aria-hidden="true" />
          <label htmlFor={fileInputId} className="mt-2 text-sm font-semibold text-text-primary">
            Drag &amp; Drop Rural EC Billing / Substation CSV (Max 10 MB)
          </label>
          <p id={fileHelpId} className="mt-1 text-xs text-text-muted">
            Fuzzy header mapper auto-normalizes messy EC columns and strips formula-injection
            prefixes (<code>=</code>, <code>+</code>, <code>-</code>, <code>@</code>).
          </p>
          <input
            id={fileInputId}
            name="file"
            type="file"
            accept=".csv,text/csv"
            aria-describedby={fileHelpId}
            onChange={(e) => {
              setSelectedFile(e.target.files?.[0] ?? null);
              setErrorMessage(null);
            }}
            className="mt-4 block w-full max-w-md text-xs text-text-muted file:mr-3 file:border-0 file:bg-surface-elevated file:px-3 file:py-1.5 file:font-mono file:text-xs file:text-accent"
          />

          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <button
              type="submit"
              disabled={submitting}
              className="border border-accent bg-transparent uppercase tracking-[0.14em] px-4 py-2 text-xs font-semibold text-accent hover:bg-accent hover:text-obsidian disabled:opacity-60"
            >
              {submitting ? "Running ETL & Isolation Forest..." : "Ingest & Disaggregate CSV"}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                const sample = new File([SAMPLE_MESSY_EC_CSV], "messy-rural-ec-sample.csv", {
                  type: "text/csv",
                });
                setSelectedFile(sample);
                void uploadCsvFile(sample);
              }}
              className="border border-warn/45 bg-warn/10 px-4 py-2 font-mono text-xs font-semibold text-warn hover:bg-warn/20 disabled:opacity-60"
            >
              Test Messy EC Sheet (with Formula Probes)
            </button>
          </div>
        </div>

        <div role="status" aria-live="polite" className="mt-4 space-y-3">
          {errorMessage !== null && (
            <div className="border border-bleed/50 bg-bleed/10 px-4 py-2.5 text-xs text-bleed">
              {errorMessage}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="border border-[rgba(200,192,176,0.14)] bg-obsidian/80 p-3.5">
              <div className="font-mono text-[11px] text-text-muted">DATA CONFIDENCE SCORE</div>
              <div
                className={`tabular-nums-mono mt-1 text-xl font-bold ${
                  analysis.data_confidence_score >= 95 ? "text-pass" : "text-bleed"
                }`}
              >
                {analysis.data_confidence_score.toFixed(1)}%
              </div>
            </div>
            <div className="border border-[rgba(200,192,176,0.14)] bg-obsidian/80 p-3.5">
              <div className="font-mono text-[11px] text-text-muted">
                MONTHLY BLEED ABOVE ERC CAP
              </div>
              <div className="tabular-nums-mono mt-1 text-xl font-bold text-bleed">
                {formatPHP(analysis.total_monthly_bleed_php)}
              </div>
            </div>
            <div className="border border-[rgba(200,192,176,0.14)] bg-obsidian/80 p-3.5">
              <div className="font-mono text-[11px] text-text-muted">TRANCHE GATE STATUS</div>
              <div className="mt-1 flex items-center gap-1.5 font-mono text-sm font-semibold">
                {analysis.tranche_gate_status === "GATE_LOCKED" ? (
                  <>
                    <Lock className="h-4 w-4 text-warn" aria-hidden="true" />
                    <span className="text-warn">GATE LOCKED</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4 text-pass" aria-hidden="true" />
                    <span className="text-pass">ELIGIBLE</span>
                  </>
                )}
              </div>
            </div>
            <div className="border border-[rgba(200,192,176,0.14)] bg-obsidian/80 p-3.5">
              <div className="font-mono text-[11px] text-text-muted">
                SANITIZED / HASHED TOKENS
              </div>
              <div className="tabular-nums-mono mt-1 text-xl font-bold text-accent">
                {analysis.sanitized_cell_count ?? 0} cells · {analysis.hashed_account_count} accts
              </div>
            </div>
          </div>

          {analysis.hashed_account_previews && analysis.hashed_account_previews.length > 0 && (
            <div className="border border-pass/30 bg-pass/10 p-3">
              <div className="mb-2 flex items-center gap-2 font-mono text-[11px] text-pass">
                <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  RA 10173 LIVE PRIVACY PROOF — SHA-256 TRUNCATED ACCOUNT TOKENS (RAW PII NEVER
                  EXPOSED)
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {analysis.hashed_account_previews.map((hash) => (
                  <span
                    key={hash}
                    className="tabular-nums-mono border border-pass/35 bg-obsidian px-2 py-1 text-[11px] text-accent"
                  >
                    {hash}…
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </form>

      <FeederBleedMap feeders={analysis.feeders} />

      {/* Responsive Feeder Loss Disaggregation Table */}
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
              Feeder Bleed Ranking ({analysis.feeders.length} Feeders · Sorted by Monthly
              Unrecovered PHP Bleed above ERC Cap)
            </caption>
            <thead>
              <tr className="border-b border-[rgba(200,192,176,0.18)] font-mono text-[11px] text-text-muted">
                <th className="py-2.5 pr-4">FEEDER</th>
                <th className="py-2.5 pr-4">EC</th>
                <th className="py-2.5 pr-4">TOTAL DSL</th>
                <th className="py-2.5 pr-4">TECH LOSS</th>
                <th className="py-2.5 pr-4">NON-TECH LOSS</th>
                <th className="py-2.5 pr-4">ERC CAP</th>
                <th className="py-2.5 pr-4">MONTHLY BLEED (PHP)</th>
                <th className="py-2.5">PRIMARY DRIVER</th>
              </tr>
            </thead>
            <tbody>
              {analysis.feeders.slice(0, 18).map((feeder) => (
                <tr
                  key={feeder.feeder_code}
                  className="border-b border-[rgba(200,192,176,0.1)] text-text-primary"
                >
                  <th
                    scope="row"
                    className="tabular-nums-mono py-2.5 pr-4 font-semibold text-accent"
                  >
                    {feeder.feeder_code}
                  </th>
                  <td data-label="EC" className="py-2.5 pr-4 text-text-muted">
                    {feeder.ec_code}
                  </td>
                  <td data-label="Total DSL" className="tabular-nums-mono py-2.5 pr-4 font-semibold">
                    {feeder.total_dsl_pct.toFixed(2)}%
                  </td>
                  <td data-label="Tech Loss" className="tabular-nums-mono py-2.5 pr-4">
                    {feeder.technical_loss_pct.toFixed(2)}%
                  </td>
                  <td data-label="Non-Tech" className="tabular-nums-mono py-2.5 pr-4 text-warn">
                    {feeder.non_technical_loss_pct.toFixed(2)}%
                  </td>
                  <td data-label="ERC Cap" className="tabular-nums-mono py-2.5 pr-4 text-text-muted">
                    {feeder.erc_cap_pct.toFixed(2)}%
                  </td>
                  <td data-label="Monthly Bleed" className="tabular-nums-mono py-2.5 pr-4 font-semibold text-bleed">
                    {formatPHP(feeder.monthly_unrecovered_bleed_php)}
                  </td>
                  <td data-label="Driver" className="py-2.5 font-mono text-[11px]">
                    <span
                      className={
                        feeder.dominant_driver === "NON_TECHNICAL_PILFERAGE"
                          ? "text-warn"
                          : feeder.dominant_driver === "TECHNICAL_OVERLOAD"
                            ? "text-steel"
                            : "text-pass"
                      }
                    >
                      {feeder.dominant_driver}
                    </span>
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
