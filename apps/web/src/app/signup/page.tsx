import { SignupFormClient } from "@/components/SignupFormClient";
import { AntigravityGridCanvas } from "@/components/AntigravityGridCanvas";

export default function SignupPage() {
  return (
    <main className="mx-auto grid min-h-[calc(100vh-76px)] max-w-7xl items-center gap-10 px-5 py-12 sm:px-8 lg:grid-cols-12">
      <div className="relative hidden min-h-[560px] flex-col justify-between overflow-hidden border border-[rgba(236,230,218,0.16)] bg-surface/50 p-10 lg:col-span-6 lg:flex">
        <AntigravityGridCanvas mode="hero" showControls={false} />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-linear-to-b from-surface/90 via-surface/30 to-surface/90" />
        <div className="relative z-10 space-y-4">
          <span className="text-xs text-pass">
            RA 10173 · ERC LOSS GOVERNANCE · MULTI-TENANT RLS
          </span>
          <h2 className="font-display text-4xl font-medium leading-tight text-text-primary">
            Provision Your Organization&apos;s Turnaround Workspace.
          </h2>
          <p className="text-sm leading-relaxed text-text-muted">
            Accounts are secured with per-user scrypt salts, signed HttpOnly session cookies, and
            strict role-based mutation controls.
          </p>
        </div>

        <ul className="relative z-10 space-y-2.5 border-t border-[rgba(236,230,218,0.14)] pt-6 text-xs text-text-muted">
          <li>• CEO Portfolio View: full Monte Carlo stress &amp; CAPEX ceiling modeling</li>
          <li>• EC General Manager: hardened CSV ingestion &amp; Isolation Forest triage</li>
          <li>• Field Auditor: offline IndexedDB pilferage inspection logging</li>
          <li>• ERC Compliance Read-Only: immutable read-only regulatory oversight</li>
        </ul>
      </div>

      <div className="flex justify-center lg:col-span-6">
        <SignupFormClient />
      </div>
    </main>
  );
}
