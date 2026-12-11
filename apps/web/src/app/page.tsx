import Link from "next/link";
import { AntigravityGridCanvas } from "@/components/AntigravityGridCanvas";
import {
  ArrowRight,
  DatabaseZap,
  GitBranch,
  Lock,
  ShieldAlert,
  ShieldCheck,
  TrendingDown,
  Zap,
} from "lucide-react";
import { disaggregateFeedersFallback } from "@/lib/domain-engines";
import {
  ERC_CAP_CLUSTER_3_PCT,
  ERC_CAP_CLUSTER_1_PCT,
  ERC_CAP_CLUSTER_2_PCT,
  formatPHPCompact,
  MERALCO_BENCHMARK_DSL_PCT,
  MERALCO_RETAIL_RATE_PHP_KWH,
} from "@/lib/ph-format";
import { LUZON_WESM_TICKERS, PARTNER_ECS, PORTFOLIO_FEEDERS_45 } from "@/lib/ph-grid-data";

const PILLARS = [
  {
    title: "Feeder Loss Triage & ML Disaggregation",
    href: "/dashboard/feeders",
    icon: TrendingDown,
    metric: "45 FEEDERS · 3 RURAL ECS",
    summary:
      "Isolation Forest separates Technical Overload from Non-Technical Pilferage, ranking every feeder by monthly unrecovered PHP cash bleed above ERC Distribution System Loss caps.",
  },
  {
    title: "Performance-Gated Capital Tranches",
    href: "/dashboard/tranches",
    icon: GitBranch,
    metric: "95.0% AUDIT CONFIDENCE GATE",
    summary:
      "Automated disbursement locks freeze provincial CAPEX tranches whenever EC billing confidence drops below 95% or 3-month rolling DSL misses contracted JV milestones.",
  },
  {
    title: "Macro Fuel & Pax Silica Stress Shield",
    href: "/dashboard/macro-shield",
    icon: ShieldAlert,
    metric: "1,000-ITER MONTE CARLO",
    summary:
      "Computes a real-time Safe Provincial CAPEX Ceiling by stress-testing DU liquidity against LNG/coal price shocks, El Niño hydro derating, and New Clark City 3 GW load draws.",
  },
] as const;

const SECURITY_CONTROLS = [
  {
    title: "Air-Gapped OT Read-Only Posture",
    detail:
      "Zero SCADA actuator or breaker write endpoints. All telemetry flows strictly one-way into governance analytics.",
    icon: ShieldCheck,
  },
  {
    title: "RA 10173 Account Pseudonymization",
    detail:
      "Consumer account numbers are hashed server-side using SHA-256 + tenant salt before persistence or ML dispatch.",
    icon: Lock,
  },
  {
    title: "PostgreSQL 18.7 Row-Level Security",
    detail:
      "Every business table enforces FORCE ROW LEVEL SECURITY bound to verified session JWT organization claims.",
    icon: DatabaseZap,
  },
] as const;

export default function ExecutiveEntryPage() {
  const baselinePortfolio = disaggregateFeedersFallback(
    "3f2504e0-4f89-11d3-9a0c-0305e82c3301",
    PORTFOLIO_FEEDERS_45,
    95.4,
    12.5,
    0,
  );

  return (
    <main className="flex flex-col">
      {/* Section 1: Spacious Full-Bleed Antigravity Hero */}
      <section className="relative flex min-h-[80vh] items-center overflow-hidden border-b border-[rgba(236,230,218,0.12)]">
        <AntigravityGridCanvas mode="hero" showControls={true} />
        {/* Fade the grid out behind the headline so text never sits on moving lines. */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_62%_58%_at_50%_50%,rgba(24,25,28,0.96)_0%,rgba(24,25,28,0.8)_55%,rgba(24,25,28,0.2)_100%)]" />

        <div className="relative z-10 mx-auto w-full max-w-7xl px-5 py-20 sm:px-8 lg:py-28">
          <div data-reveal-group="" className="mx-auto max-w-4xl space-y-7 text-center">
            <div className="inline-flex items-center gap-2.5 border border-accent/35 bg-surface/85 px-4 py-1.5 text-xs text-accent">
              <span>PHILIPPINE DISTRIBUTION UTILITY CAPITAL GOVERNANCE DSS</span>
            </div>

            <h1 className="font-display text-5xl font-medium leading-[1.04] text-text-primary sm:text-7xl">
              Stabilize Rural Electric Cooperatives Without Risking Core Grid Liquidity.
            </h1>

            <p className="mx-auto max-w-2xl text-base leading-relaxed text-text-muted sm:text-lg">
              Engineered for private Philippine Distribution Utilities (benchmark:{" "}
              <span className="tabular-nums-mono font-semibold text-text-primary">
                {MERALCO_BENCHMARK_DSL_PCT}% DSL
              </span>
              ,{" "}
              <span className="tabular-nums-mono font-semibold text-text-primary">
                ₱{MERALCO_RETAIL_RATE_PHP_KWH.toFixed(2)}/kWh
              </span>
              ) executing performance-gated turnarounds of 14.2%–18.8% loss rural ECs amid WESM
              volatility and the 3 GW Pax Silica demand shock.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
              <Link
                href="/dashboard/macro-shield"
                className="inline-flex items-center gap-2.5 border border-accent bg-transparent uppercase tracking-[0.06em] px-6 py-3.5 text-sm font-semibold text-accent transition-colors hover:bg-accent hover:text-page"
              >
                <Zap className="h-4 w-4" aria-hidden="true" />
                <span>Open the dashboard</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/signup"
                className="inline-flex items-center gap-2 border border-[rgba(236,230,218,0.24)] bg-surface/85 px-6 py-3.5 text-sm font-semibold text-text-primary transition-colors hover:border-accent/50 hover:bg-surface-elevated"
              >
                <span>Create Executive Account</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Live Luzon Reserve Margin & IEMOP WESM Telemetry Strip */}
      <section aria-label="Live Luzon Grid Telemetry" className="border-b border-[rgba(236,230,218,0.1)] bg-page/70 py-12">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs tracking-wider text-accent">
              LUZON GRID &amp; IEMOP WESM CLEARING SNAPSHOT
            </span>
            <span className="tabular-nums-mono text-xs text-text-muted">
              TIMEZONE: ASIA/MANILA (UTC+8)
            </span>
          </div>

          <div data-reveal-group="" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {LUZON_WESM_TICKERS.map((tick) => (
              <div key={tick.intervalLabel} className="glass-card p-5">
                <div className="flex items-center justify-between text-xs">
                  <span className="tabular-nums-mono text-text-muted">
                    {tick.region} · {tick.intervalLabel}
                  </span>
                  <span
                    className={
                      tick.status === "NORMAL"
                        ? "text-pass"
                        : tick.status === "YELLOW ALERT"
                          ? "text-warn"
                          : "text-bleed"
                    }
                  >
                    {tick.status}
                  </span>
                </div>
                <div className="mt-3 flex items-baseline justify-between">
                  <span className="tabular-nums-mono text-2xl font-bold text-text-primary">
                    ₱{tick.clearingPricePhpKwh.toFixed(2)}
                    <span className="text-xs font-normal text-text-muted">/kWh</span>
                  </span>
                  <span className="tabular-nums-mono text-xs text-accent">
                    {tick.reserveMarginMw} MW res.
                  </span>
                </div>
              </div>
            ))}

            <div className="glass-card border-bleed/35 p-5">
              <div className="text-xs text-bleed">3-EC EXCESS BLEED ABOVE CAP</div>
              <div className="mt-3 flex items-baseline justify-between">
                <span className="tabular-nums-mono text-2xl font-bold text-text-primary">
                  {formatPHPCompact(baselinePortfolio.total_monthly_bleed_php)}
                  <span className="text-xs font-normal text-text-muted">/mo</span>
                </span>
                <span className="tabular-nums-mono text-xs text-text-muted">
                  {baselinePortfolio.portfolio_dsl_pct}% DSL
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: 3-Pillar Decision Architecture */}
      <section id="architecture" className="mx-auto w-full max-w-7xl px-5 py-20 sm:px-8">
        <div data-reveal="" className="mx-auto max-w-2xl text-center">
          <span className="text-xs tracking-wider text-accent">
            INTEGRATED CAPITAL GOVERNANCE ARCHITECTURE
          </span>
          <h2 className="mt-3 font-display text-4xl font-medium leading-tight text-text-primary">
            Three Synchronized Modules for Turnaround Discipline
          </h2>
          <p className="mt-3 text-base text-text-muted">
            Each workspace module enforces quantitative ERC caps, ML anomaly disaggregation, and
            automated tranche gates before provincial CAPEX leaves the balance sheet.
          </p>
        </div>

        <div data-reveal-group="" className="mt-10 grid gap-6 md:grid-cols-3">
          {PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <Link
                key={pillar.title}
                href={pillar.href}
                className="glass-panel interactive-lift group flex flex-col justify-between p-7"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-11 w-11 items-center justify-center border border-accent/35 bg-accent/12 text-accent">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="tabular-nums-mono border border-[rgba(236,230,218,0.18)] px-3 py-1 text-xs text-text-muted">
                      {pillar.metric}
                    </span>
                  </div>
                  <h3 className="mt-6 font-display text-[1.7rem] font-medium leading-tight text-text-primary group-hover:text-accent">
                    {pillar.title}
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-text-muted">{pillar.summary}</p>
                </div>

                <div className="mt-7 inline-flex items-center gap-2 text-xs font-semibold text-accent">
                  <span>Enter Module</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Section 4: Partner Rural Electric Cooperative Baseline */}
      <section
        id="ec-portfolio"
        className="border-y border-[rgba(236,230,218,0.1)] bg-surface/35 py-20"
      >
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div data-reveal="" className="flex flex-col items-center gap-4 text-center">
            <div>
              <span className="text-xs tracking-wider text-accent">
                24-MONTH SYNTHETIC RURAL COOPERATIVE BENCHMARKS
              </span>
              <h2 className="mt-3 font-display text-4xl font-medium leading-tight text-text-primary">
                Target Turnaround Portfolio (45 Feeders)
              </h2>
            </div>
            <p className="tabular-nums-mono text-xs text-text-muted">
              ERC DSL CAPS · CLUSTER 1: {ERC_CAP_CLUSTER_1_PCT}% · CLUSTER 2: {ERC_CAP_CLUSTER_2_PCT}% · CLUSTER 3: {ERC_CAP_CLUSTER_3_PCT}%
            </p>
          </div>

          <div data-reveal-group="" className="mt-10 grid gap-6 md:grid-cols-3">
            {PARTNER_ECS.map((ec) => (
              <div key={ec.ecCode} className="glass-card p-6">
                <div className="flex items-center justify-between">
                  <span className="text-base font-bold text-text-primary">
                    {ec.ecCode}
                  </span>
                  <span
                    className={
                      ec.dataConfidenceScore < 95
                        ? "tabular-nums-mono  bg-bleed/15 px-3 py-1 text-xs font-semibold text-bleed"
                        : "tabular-nums-mono  bg-pass/15 px-3 py-1 text-xs font-semibold text-pass"
                    }
                  >
                    CONF {ec.dataConfidenceScore.toFixed(1)}%
                  </span>
                </div>
                <div className="mt-1.5 text-sm text-text-muted">
                  {ec.ecName} · {ec.province}
                </div>

                <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-[rgba(236,230,218,0.12)] pt-5 text-xs">
                  <div>
                    <dt className="text-text-muted">Baseline System Loss</dt>
                    <dd className="tabular-nums-mono mt-1 text-lg font-bold text-bleed">
                      {ec.baselineDslPct.toFixed(2)}%
                    </dd>
                  </div>
                  <div>
                    <dt className="text-text-muted">ERC {ec.ercCluster} Cap</dt>
                    <dd className="tabular-nums-mono mt-1 text-lg font-bold text-accent">
                      {ec.ercCapPct.toFixed(2)}%
                    </dd>
                  </div>
                </dl>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 5: Fortified Security & Compliance Posture */}
      <section id="security" className="mx-auto w-full max-w-7xl px-5 py-20 sm:px-8">
        <div data-reveal="" className="mx-auto max-w-2xl text-center">
          <span className="text-xs tracking-wider text-pass">
            DEFENSE-IN-DEPTH GOVERNANCE
          </span>
          <h2 className="mt-3 font-display text-4xl font-medium leading-tight text-text-primary">
            Fortified for Philippine Energy &amp; Privacy Regulation
          </h2>
        </div>

        <div data-reveal-group="" className="mt-10 grid gap-6 md:grid-cols-3">
          {SECURITY_CONTROLS.map((ctrl) => {
            const Icon = ctrl.icon;
            return (
              <div key={ctrl.title} className="glass-card p-6">
                <Icon className="h-5 w-5 text-pass" aria-hidden="true" />
                <h3 className="mt-4 font-display text-2xl font-medium text-text-primary">{ctrl.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-text-muted">{ctrl.detail}</p>
              </div>
            );
          })}
        </div>
      </section>

      <footer className="border-t border-[rgba(236,230,218,0.12)] bg-page/90 py-8">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-4 px-5 text-xs text-text-muted sm:flex-row sm:items-center sm:px-8">
          <span className="">
            BLACKSTART · AIR-GAPPED OT READ-ONLY · RA 10173 COMPLIANT
          </span>
          <div className="flex items-center gap-5">
            <Link href="/login" className="hover:text-text-primary">
              Executive Sign In
            </Link>
            <Link href="/signup" className="hover:text-text-primary">
              Provision Account
            </Link>
          </div>
        </div>
      </footer>
    </main>
  );
}
