"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, BadgeCheck, PenLine } from "lucide-react";
import { z } from "zod";
import { getCsrfHeaders } from "@/lib/csrf-client";
import { SIGNATORY_SLOTS, type SignatorySlot } from "@/lib/erc-report";
import { formatManilaTimestamp } from "@/lib/ph-format";
import { useBlackstartRbac } from "@/lib/rbac";

const SignoffSchema = z.object({
  id: z.string(),
  reportPeriod: z.string(),
  slot: z.enum(["PREPARED", "REVIEWED", "APPROVED", "NOTED"]),
  signerName: z.string(),
  signerRole: z.string(),
  reportDigest: z.string(),
  signedAt: z.string(),
});

const StateSchema = z.object({
  report_period: z.string(),
  report_digest: z.string(),
  storage: z.enum(["postgres", "memory"]),
  signoffs: z.array(SignoffSchema),
});

type SignoffState = z.infer<typeof StateSchema>;

/**
 * Section 5 of the ERC report: four signature lines backed by the append-only
 * erc_report_signoffs table. Each signature stores a SHA-256 fingerprint of the report's
 * figures, so a reader can see whether the numbers changed after signing.
 */
export function ErcSignoffPanel() {
  const { user } = useBlackstartRbac();
  const [state, setState] = useState<SignoffState | null>(null);
  const [busySlot, setBusySlot] = useState<SignatorySlot | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/erc-report/signoffs", { cache: "no-store" });
      if (!res.ok) {
        setError("Could not load sign-offs.");
        return;
      }
      const parsed = StateSchema.safeParse(await res.json());
      if (parsed.success) {
        setState(parsed.data);
        setError(null);
      }
    } catch {
      setError("Could not load sign-offs.");
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function sign(slot: SignatorySlot): Promise<void> {
    setBusySlot(slot);
    setError(null);
    try {
      const res = await fetch("/api/v1/erc-report/signoffs", {
        method: "POST",
        headers: getCsrfHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ slot }),
      });
      if (!res.ok) {
        const body: unknown = await res.json().catch(() => null);
        const message =
          typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
            ? body.error
            : "Could not record the sign-off.";
        setError(message);
      }
      await load();
    } finally {
      setBusySlot(null);
    }
  }

  return (
    <div className="mt-4 space-y-5">
      <div className="grid gap-8 sm:grid-cols-2">
        {SIGNATORY_SLOTS.map((spec) => {
          const signed = state?.signoffs.find((s) => s.slot === spec.slot);
          const canSign = user !== null && user.emailVerified && user.role === spec.role && signed === undefined;
          const digestMatches = signed !== undefined && state !== null && signed.reportDigest === state.report_digest;

          return (
            <div key={spec.slot}>
              <div className="text-xs text-text-muted">{spec.title}</div>
              <div className="mt-3 flex min-h-12 items-end">
                {signed !== undefined ? (
                  <span className="font-display text-2xl italic text-text-primary print:text-black">
                    {signed.signerName}
                  </span>
                ) : canSign ? (
                  <button
                    type="button"
                    onClick={() => void sign(spec.slot)}
                    disabled={busySlot !== null}
                    className="inline-flex items-center gap-1.5 border border-accent/50 bg-accent/10 px-3.5 py-2 text-xs font-semibold text-accent hover:bg-accent/20 disabled:opacity-50 print:hidden"
                  >
                    <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
                    {busySlot === spec.slot ? "Signing…" : `Sign as ${spec.title.toLowerCase().replace(" by", "")}`}
                  </button>
                ) : (
                  <span className="text-xs text-text-muted print:hidden">Awaiting {spec.label}</span>
                )}
              </div>
              <div className="mt-1 border-b border-text-muted print:border-black" />
              <div className="mt-1.5 flex flex-wrap justify-between gap-2 text-xs text-text-muted">
                <span>{spec.label}</span>
                <span className="tabular-nums-mono">
                  {signed !== undefined ? formatManilaTimestamp(new Date(signed.signedAt)) : "Date: ____________"}
                </span>
              </div>
              {signed !== undefined && (
                <div
                  className={`mt-1.5 inline-flex items-center gap-1 text-xs ${digestMatches ? "text-pass" : "text-warn"} print:text-black`}
                >
                  {digestMatches ? (
                    <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {digestMatches
                    ? "Figures unchanged since signing"
                    : "Report figures changed after this signature"}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {error !== null && (
        <p role="alert" className="text-xs text-bleed print:hidden">
          {error}
        </p>
      )}

      <p className="text-xs text-text-muted">
        {state === null ? (
          "Loading sign-off record…"
        ) : (
          <>
            Reporting period <span className="tabular-nums-mono text-text-primary">{state.report_period}</span> ·
            report fingerprint (SHA-256){" "}
            <span className="tabular-nums-mono text-text-primary" title={state.report_digest}>
              {state.report_digest.slice(0, 16)}…
            </span>{" "}
            ·{" "}
            {state.storage === "postgres"
              ? "signatures are stored append-only in the database and cannot be edited or removed"
              : "signatures are held in memory (no database configured)"}
            . Each line can only be signed by its own role.
          </>
        )}
      </p>
    </div>
  );
}
