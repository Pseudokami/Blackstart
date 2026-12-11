import { LoginFormClient } from "@/components/LoginFormClient";
import { AntigravityGridCanvas } from "@/components/AntigravityGridCanvas";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const resolved = await searchParams;
  const candidate = resolved.next ?? "/dashboard/macro-shield";
  const safeNext =
    candidate.startsWith("/") && !candidate.startsWith("//")
      ? candidate
      : "/dashboard/macro-shield";

  return (
    <main className="mx-auto grid min-h-[calc(100vh-76px)] max-w-7xl items-center gap-10 px-5 py-12 sm:px-8 lg:grid-cols-12">
      <div className="relative hidden min-h-[520px] flex-col justify-between overflow-hidden border border-[rgba(236,230,218,0.16)] bg-surface/50 p-10 lg:col-span-6 lg:flex">
        <AntigravityGridCanvas mode="hero" showControls={false} />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-linear-to-b from-surface/90 via-surface/30 to-surface/90" />
        <div className="relative z-10 space-y-4">
          <span className="text-xs tracking-[0.06em] text-accent">
            ZERO-TRUST TENANT ISOLATION · POSTGRESQL 18.7 RLS
          </span>
          <h2 className="font-display text-4xl font-medium leading-tight text-text-primary">
            Read-Only Grid Governance for Executive Capital Allocation.
          </h2>
          <p className="text-sm leading-relaxed text-text-muted">
            Every authenticated session enforces tenant-scoped JWT claims, double-submit CSRF
            headers, and RA 10173 SHA-256 consumer pseudonymization.
          </p>
        </div>

        <div className="relative z-10 grid grid-cols-2 gap-4 border-t border-[rgba(236,230,218,0.14)] pt-6 text-xs">
          <div>
            <div className="text-text-muted">DEMO ACCOUNT</div>
            <div className="tabular-nums-mono mt-1 text-accent">ceo@meralco-blackstart.ph</div>
          </div>
          <div>
            <div className="text-text-muted">OT WRITE ENDPOINTS</div>
            <div className="mt-1 text-pass">0 (AIR-GAPPED)</div>
          </div>
        </div>
      </div>

      <div className="flex justify-center lg:col-span-6">
        <LoginFormClient nextPath={safeNext} />
      </div>
    </main>
  );
}
