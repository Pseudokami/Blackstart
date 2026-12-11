"use client";

import { useId, useState } from "react";
import { formatPHP } from "@/lib/ph-format";
import { PARTNER_ECS } from "@/lib/ph-grid-data";
import type { DisaggregatedFeederResult } from "@/lib/schemas";

/** Map window: central & southern Luzon (decimal degrees). */
const LON_MIN = 119.7;
const LON_MAX = 124.4;
const LAT_MIN = 12.4;
const LAT_MAX = 16.4;
const WIDTH = 600;
const LON_SCALE = Math.cos((((LAT_MIN + LAT_MAX) / 2) * Math.PI) / 180);
const HEIGHT = Math.round((WIDTH * (LAT_MAX - LAT_MIN)) / ((LON_MAX - LON_MIN) * LON_SCALE));

function project(lat: number, lon: number): { x: number; y: number } {
  return {
    x: ((lon - LON_MIN) / (LON_MAX - LON_MIN)) * WIDTH,
    y: ((LAT_MAX - lat) / (LAT_MAX - LAT_MIN)) * HEIGHT,
  };
}

/**
 * Coarse, hand-simplified Luzon coastline (lat, lon). Illustrative only: it shows where
 * the partner ECs sit relative to Metro Manila and New Clark City, not exact shorelines.
 */
const LUZON_OUTLINE: ReadonlyArray<readonly [number, number]> = [
  [18.5, 122.15], [18.36, 121.64], [18.56, 120.85], [18.2, 120.5], [17.57, 120.38],
  [16.6, 120.3], [16.4, 119.9], [16.05, 120.2], [15.5, 119.9], [14.85, 120.25],
  [14.43, 120.5], [14.6, 120.75], [14.55, 120.95], [14.48, 120.9], [14.07, 120.63],
  [13.85, 120.62], [13.75, 121.05], [13.93, 121.6], [13.52, 122.4], [13.2, 122.6],
  [13.5, 123.05], [12.9, 123.6], [12.67, 123.87], [12.58, 124.08], [12.75, 124.13],
  [12.92, 124.12], [13.14, 123.75], [13.36, 123.73], [13.77, 123.86], [13.75, 123.25],
  [14.11, 122.95], [14.74, 121.65], [15.39, 121.39], [15.76, 121.56], [16.28, 122.12],
  [17.06, 122.43], [17.4, 122.25],
];

const LANDMARKS = [
  { label: "Metro Manila (Meralco franchise)", lat: 14.6, lon: 120.98, labelSide: "right" },
  { label: "New Clark City (Pax Silica)", lat: 15.36, lon: 120.53, labelSide: "below" },
] as const;

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

function driverColor(driver: DisaggregatedFeederResult["dominant_driver"]): string {
  if (driver === "NON_TECHNICAL_PILFERAGE") {
    return "#F59E0B";
  }
  if (driver === "TECHNICAL_OVERLOAD") {
    return "#6366F1";
  }
  return "#10B981";
}

export function FeederBleedMap({ feeders }: { feeders: ReadonlyArray<DisaggregatedFeederResult> }) {
  const titleId = useId();
  const descId = useId();
  const [focused, setFocused] = useState<string | null>(null);

  const maxBleed = Math.max(1, ...feeders.map((f) => f.monthly_unrecovered_bleed_php));
  const outline = LUZON_OUTLINE.map(([lat, lon]) => {
    const p = project(lat, lon);
    return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
  }).join(" ");

  // Place each EC's feeders on a small sunflower spiral around its substation.
  const indexByEc = new Map<string, number>();
  const points = feeders.flatMap((feeder) => {
    const ec = PARTNER_ECS.find((item) => item.ecCode === feeder.ec_code);
    if (ec === undefined) {
      return [];
    }
    const idx = indexByEc.get(ec.ecCode) ?? 0;
    indexByEc.set(ec.ecCode, idx + 1);
    const radiusDeg = 0.07 + 0.05 * Math.sqrt(idx);
    const angle = idx * GOLDEN_ANGLE;
    const p = project(
      ec.substationLat + radiusDeg * Math.sin(angle),
      ec.substationLon + (radiusDeg * Math.cos(angle)) / LON_SCALE,
    );
    const r = 2.5 + 8 * Math.sqrt(feeder.monthly_unrecovered_bleed_php / maxBleed);
    return [{ feeder, ...p, r }];
  });
  const unmappedCount = feeders.length - points.length;
  const focusedPoint = points.find((pt) => pt.feeder.feeder_code === focused);

  const topThree = [...feeders]
    .sort((a, b) => b.monthly_unrecovered_bleed_php - a.monthly_unrecovered_bleed_php)
    .slice(0, 3)
    .map((f) => `${f.feeder_code} (${formatPHP(f.monthly_unrecovered_bleed_php)})`)
    .join(", ");

  return (
    <div className="rounded-xl border border-[rgba(148,163,184,0.14)] bg-surface/90 p-5 backdrop-blur">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={titleId} className="text-sm font-semibold text-text-primary">
          Feeder Bleed Map · Central &amp; Southern Luzon
        </h2>
        <span className="font-mono text-[11px] text-text-muted">
          Dot size = monthly unrecovered PHP above ERC cap · synthetic demo data
        </span>
      </div>
      <p id={descId} className="sr-only">
        Map of {points.length} feeders clustered around their cooperative substations. Highest
        unrecovered cost: {topThree}. The ranking table below lists every feeder.
      </p>

      <div className="mt-3 grid gap-4 lg:grid-cols-[1fr_15rem]">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-labelledby={titleId}
          aria-describedby={descId}
          className="h-auto w-full rounded-lg border border-[rgba(148,163,184,0.12)] bg-obsidian"
        >
          {/* Graticule every degree */}
          {Array.from({ length: 5 }, (_, i) => LON_MIN + 0.3 + i).map((lon) => {
            const { x } = project(LAT_MIN, lon);
            return (
              <line key={`lon-${lon}`} x1={x} x2={x} y1={0} y2={HEIGHT} stroke="rgba(148,163,184,0.08)" />
            );
          })}
          {Array.from({ length: 4 }, (_, i) => LAT_MIN + 0.6 + i).map((lat) => {
            const { y } = project(lat, LON_MIN);
            return (
              <line key={`lat-${lat}`} x1={0} x2={WIDTH} y1={y} y2={y} stroke="rgba(148,163,184,0.08)" />
            );
          })}

          <polygon points={outline} fill="rgba(34,211,238,0.06)" stroke="rgba(34,211,238,0.35)" strokeWidth={1.2} />

          {LANDMARKS.map((mark) => {
            const p = project(mark.lat, mark.lon);
            return (
              <g key={mark.label}>
                <rect x={p.x - 3.5} y={p.y - 3.5} width={7} height={7} fill="#F1F5F9" transform={`rotate(45 ${p.x} ${p.y})`} />
                <text
                  x={mark.labelSide === "below" ? p.x - 12 : p.x + 9}
                  y={mark.labelSide === "below" ? p.y + 32 : p.y + 4}
                  fontSize={11}
                  fill="#94A3B8"
                >
                  {mark.label}
                </text>
              </g>
            );
          })}

          {PARTNER_ECS.map((ec) => {
            const p = project(ec.substationLat, ec.substationLon);
            const nearRightEdge = p.x > WIDTH - 150;
            return (
              <text
                key={ec.ecCode}
                x={nearRightEdge ? p.x - 44 : p.x + 44}
                y={p.y - 36}
                fontSize={12}
                fontWeight={700}
                fill="#F1F5F9"
                textAnchor={nearRightEdge ? "end" : "start"}
              >
                {ec.ecCode}
              </text>
            );
          })}

          {points
            .slice()
            .sort((a, b) => b.r - a.r)
            .map((pt) => (
              <circle
                key={pt.feeder.feeder_code}
                cx={pt.x}
                cy={pt.y}
                r={pt.r}
                fill={driverColor(pt.feeder.dominant_driver)}
                fillOpacity={focused === pt.feeder.feeder_code ? 0.95 : 0.55}
                stroke={focused === pt.feeder.feeder_code ? "#F1F5F9" : driverColor(pt.feeder.dominant_driver)}
                strokeWidth={focused === pt.feeder.feeder_code ? 2 : 1}
                onMouseEnter={() => setFocused(pt.feeder.feeder_code)}
                onMouseLeave={() => setFocused(null)}
              >
                <title>
                  {`${pt.feeder.feeder_code}: DSL ${pt.feeder.total_dsl_pct.toFixed(2)}% (cap ${pt.feeder.erc_cap_pct.toFixed(2)}%), ${formatPHP(pt.feeder.monthly_unrecovered_bleed_php)}/mo`}
                </title>
              </circle>
            ))}
        </svg>

        <div className="space-y-3 text-xs">
          <div className="rounded-lg border border-[rgba(148,163,184,0.14)] bg-obsidian/80 p-3.5" aria-live="polite">
            {focusedPoint !== undefined ? (
              <>
                <div className="font-mono font-semibold text-cyan-live">{focusedPoint.feeder.feeder_code}</div>
                <dl className="tabular-nums-mono mt-2 space-y-1 text-text-muted">
                  <div>DSL {focusedPoint.feeder.total_dsl_pct.toFixed(2)}% · cap {focusedPoint.feeder.erc_cap_pct.toFixed(2)}%</div>
                  <div>Tech {focusedPoint.feeder.technical_loss_pct.toFixed(2)}% · Non-tech {focusedPoint.feeder.non_technical_loss_pct.toFixed(2)}%</div>
                  <div className="font-semibold text-red-bleed">{formatPHP(focusedPoint.feeder.monthly_unrecovered_bleed_php)}/mo</div>
                </dl>
              </>
            ) : (
              <span className="text-text-muted">Hover a feeder to see its losses.</span>
            )}
          </div>
          <ul className="space-y-1.5 font-mono text-[11px] text-text-muted">
            <li className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-amber-alert" />Non-technical (pilferage)</li>
            <li className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-indigo-sync" />Technical overload</li>
            <li className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-emerald-stable" />Within ERC cap</li>
            <li className="flex items-center gap-2"><span className="h-2.5 w-2.5 rotate-45 bg-text-primary" />Reference site</li>
          </ul>
          <p className="text-[11px] text-text-muted">
            Coastline simplified for illustration. Feeder positions are placed around each
            cooperative&apos;s substation.
            {unmappedCount > 0 ? ` ${unmappedCount} feeder(s) from unknown cooperatives are not plotted.` : ""}
          </p>
        </div>
      </div>
    </div>
  );
}
