import { NodalGridCanvas } from "@/components/NodalGridCanvas";
import { TelemetryIngestPanel } from "@/components/TelemetryIngestPanel";

const INVARIANT_CARDS = [
  {
    title: "Air-Gapped OT Posture",
    badge: "READ-ONLY",
    detail:
      "Zero SCADA actuator or breaker write endpoints. Telemetry flows strictly one-way from rural Electric Cooperative exports into analytical views.",
  },
  {
    title: "RA 10173 Privacy Guard",
    badge: "SHA-256 + SALT",
    detail:
      "Consumer account numbers are irreversibly hashed server-side with a tenant salt before persistence or Python ML dispatch.",
  },
  {
    title: "PostgreSQL 18.7 RLS",
    badge: "MULTI-TENANT",
    detail:
      "Every business table enforces Row-Level Security bound to jwt_organization_id() claims via parameterized pg transactions.",
  },
] as const;

const BASELINE_FEEDERS = [
  {
    feederCode: "FDR-01-NORTE",
    substation: "San Isidro 69kV/13.2kV",
    nominalKv: "13.2 kV",
    voltagePu: "0.986 p.u.",
    status: "NOMINAL",
  },
  {
    feederCode: "FDR-02-SUR",
    substation: "San Isidro 69kV/13.2kV",
    nominalKv: "13.2 kV",
    voltagePu: "0.931 p.u.",
    status: "DEGRADED",
  },
  {
    feederCode: "FDR-03-POBLACION",
    substation: "Cabiao 69kV/13.2kV",
    nominalKv: "13.2 kV",
    voltagePu: "0.979 p.u.",
    status: "NOMINAL",
  },
] as const;

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <header className="flex flex-col justify-between gap-4 border-b border-border-grid pb-5 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-3">
            <span className="rounded bg-grid-cyan/15 px-2 py-0.5 font-mono text-xs font-semibold tracking-wider text-grid-cyan">
              BLACKSTART v0.1
            </span>
            <span className="font-mono text-xs text-text-muted">
              EC DISTRIBUTION OBSERVABILITY
            </span>
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
            Grid Resilience &amp; Metering Analytics Console
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
          <span className="rounded-md border border-nominal/40 bg-nominal/10 px-3 py-1.5 text-nominal">
            OT WRITE: DISABLED
          </span>
          <span className="rounded-md border border-border-grid bg-surface px-3 py-1.5 text-text-muted">
            MAX CSV: 10 MB
          </span>
        </div>
      </header>

      <NodalGridCanvas />

      <section
        aria-label="Workspace Security and Privacy Invariants"
        className="grid gap-4 md:grid-cols-3"
      >
        {INVARIANT_CARDS.map((card) => (
          <article
            key={card.title}
            className="rounded-xl border border-border-grid bg-surface p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-text-primary">{card.title}</h2>
              <span className="rounded border border-grid-cyan/30 bg-grid-cyan/10 px-2 py-0.5 font-mono text-[11px] text-grid-cyan">
                {card.badge}
              </span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-text-muted">{card.detail}</p>
          </article>
        ))}
      </section>

      <TelemetryIngestPanel />

      <section
        aria-labelledby="baseline-feeders-heading"
        className="rounded-xl border border-border-grid bg-surface p-5 sm:p-6"
      >
        <h2
          id="baseline-feeders-heading"
          className="text-lg font-semibold text-text-primary"
        >
          Read-Only Feeder Telemetry Baseline
        </h2>
        <p className="mt-1 text-sm text-text-muted">
          Passive substation snapshots tracked per tenant organization without actuator control.
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left font-mono text-xs">
            <thead>
              <tr className="border-b border-border-grid text-text-muted">
                <th className="py-2.5 pr-4">FEEDER CODE</th>
                <th className="py-2.5 pr-4">SUBSTATION</th>
                <th className="py-2.5 pr-4">NOMINAL KV</th>
                <th className="py-2.5 pr-4">OBSERVED VOLTAGE</th>
                <th className="py-2.5">POSTURE</th>
              </tr>
            </thead>
            <tbody>
              {BASELINE_FEEDERS.map((feeder) => (
                <tr
                  key={feeder.feederCode}
                  className="border-b border-border-grid/60 text-text-primary"
                >
                  <td className="py-2.5 pr-4 font-semibold">{feeder.feederCode}</td>
                  <td className="py-2.5 pr-4 text-text-muted">{feeder.substation}</td>
                  <td className="py-2.5 pr-4">{feeder.nominalKv}</td>
                  <td className="py-2.5 pr-4">{feeder.voltagePu}</td>
                  <td className="py-2.5">
                    <span
                      className={
                        feeder.status === "NOMINAL" ? "text-nominal" : "text-amber-signal"
                      }
                    >
                      {feeder.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
