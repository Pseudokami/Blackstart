import { describe, expect, it } from "vitest";
import {
  buildErcReport,
  canonicalErcReportFigures,
  currentManilaReportPeriod,
  SIGNATORY_SLOTS,
} from "@/lib/erc-report";
import { evaluateTranches } from "@/lib/tranche-evaluation";

describe("ERC report fingerprint", () => {
  it("is deterministic for the same period", () => {
    expect(canonicalErcReportFigures("2026-12")).toBe(canonicalErcReportFigures("2026-12"));
  });

  it("changes when the period changes", () => {
    expect(canonicalErcReportFigures("2026-12")).not.toBe(canonicalErcReportFigures("2027-01"));
  });

  it("covers all three partner ECs and every tranche", () => {
    const figures = JSON.parse(canonicalErcReportFigures("2026-12")) as { ecs: unknown[]; tranches: unknown[] };
    const report = buildErcReport();
    expect(figures.ecs).toHaveLength(3);
    expect(figures.tranches).toHaveLength(report.tranches.length);
  });

  it("formats the reporting period in Asia/Manila", () => {
    // 2026-12-31 17:30 UTC is already 2027-01-01 01:30 in Manila (UTC+8).
    expect(currentManilaReportPeriod(new Date("2026-12-31T17:30:00Z"))).toBe("2027-01");
    expect(currentManilaReportPeriod(new Date("2026-12-11T03:00:00Z"))).toBe("2026-12");
  });

  it("maps each sign-off line to exactly one role", () => {
    const roles = SIGNATORY_SLOTS.map((s) => s.role);
    expect(new Set(roles).size).toBe(roles.length);
  });
});

describe("tranche evaluation with simulated inputs", () => {
  it("locks every tranche when data confidence drops below 95%", () => {
    const rows = evaluateTranches({ confidenceOverride: 89.5, collectionOverride: null });
    expect(rows.every((r) => r.gate.status === "GATE_LOCKED")).toBe(true);
    expect(rows.every((r) => r.effectiveConfidence === 89.5)).toBe(true);
  });

  it("locks every tranche when collection efficiency drops below 95%", () => {
    const rows = evaluateTranches({ confidenceOverride: 99, collectionOverride: 91 });
    expect(rows.every((r) => r.gate.status === "GATE_LOCKED")).toBe(true);
    expect(rows.every((r) => r.gate.reasons.some((reason) => reason.includes("Collection")))).toBe(true);
  });

  it("uses each tranche's live values without overrides", () => {
    const live = evaluateTranches({ confidenceOverride: null, collectionOverride: null });
    expect(live.some((r) => r.gate.status === "RELEASED")).toBe(true);
    expect(live.some((r) => r.gate.status === "GATE_LOCKED")).toBe(true);
  });
});
