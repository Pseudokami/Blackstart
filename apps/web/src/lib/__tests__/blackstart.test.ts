import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/auth";
import {
  calculateExcessLossBleedPhp,
  evaluateTrancheGate,
  parseHardenedEcCsv,
  runDeterministicMacroStress,
  sanitizeCell,
} from "@/lib/domain-engines";
import { DEFAULT_ORGANIZATION_ID } from "@/lib/ph-format";
import { SAMPLE_MESSY_EC_CSV } from "@/lib/ph-grid-data";
import { hashConsumerAccount } from "@/lib/privacy";
import { checkRateLimit } from "@/lib/rate-limit";
import { signSessionToken, verifySessionToken } from "@/lib/session-token";

describe("Blackstart Domain & Security Engines", () => {
  it("computes unrecovered PHP bleed strictly above the ERC DSL cap", () => {
    expect(calculateExcessLossBleedPhp(18.25, 10.25, 1_000_000, 7.85)).toBe(628_000);
    expect(calculateExcessLossBleedPhp(7.5, 8.25, 1_000_000, 7.85)).toBe(0);
  });

  it("strips spreadsheet formula-injection triggers from rural EC CSV cells", () => {
    expect(sanitizeCell('=HYPERLINK("http://evil.local","10042")').sanitized).toBe(true);
    expect(sanitizeCell("+PH-EC-10043").value).toBe("PH-EC-10043");
    expect(sanitizeCell("-PH-EC-10044").value).toBe("PH-EC-10044");
    expect(sanitizeCell("@PH-EC-10045").value).toBe("PH-EC-10045");

    const parsed = parseHardenedEcCsv(SAMPLE_MESSY_EC_CSV);
    expect(parsed.rows.length).toBe(6);
    expect(parsed.sanitizedCellCount).toBe(4);
  });

  it("hashes consumer accounts deterministically with RA 10173 tenant salt", () => {
    const hash1 = hashConsumerAccount("ph-ec-10042", DEFAULT_ORGANIZATION_ID, "salt-a");
    const hash2 = hashConsumerAccount("  PH-EC-10042 ", DEFAULT_ORGANIZATION_ID, "salt-a");
    const hashOther = hashConsumerAccount("PH-EC-10042", DEFAULT_ORGANIZATION_ID, "salt-b");

    expect(hash1).toHaveLength(64);
    expect(hash1).toBe(hash2);
    expect(hash1).not.toBe(hashOther);
  });

  it("locks tranche disbursement when confidence < 95% or rolling DSL misses target", () => {
    expect(evaluateTrancheGate(91.4, 10.0, 12.0, 95.0).status).toBe("GATE_LOCKED");
    expect(evaluateTrancheGate(97.2, 14.5, 12.0, 95.0).status).toBe("GATE_LOCKED");
    expect(evaluateTrancheGate(96.8, 11.4, 12.0, 95.0).status).toBe("RELEASED");
  });

  it("locks tranche disbursement when collection efficiency falls below the contracted floor", () => {
    const passing = { collectionEfficiencyPct: 96.2, minCollectionEfficiencyPct: 95.0 };
    const failing = { collectionEfficiencyPct: 88.7, minCollectionEfficiencyPct: 95.0 };

    expect(evaluateTrancheGate(96.8, 11.4, 12.0, 95.0, passing).status).toBe("RELEASED");
    const locked = evaluateTrancheGate(96.8, 11.4, 12.0, 95.0, failing);
    expect(locked.status).toBe("GATE_LOCKED");
    expect(locked.reasons).toHaveLength(1);
    expect(locked.reasons[0]).toContain("Collection Efficiency");
  });

  it("reduces reserve margin and safe CAPEX ceiling under 100% Pax Silica grid tap", () => {
    const offGrid = runDeterministicMacroStress({
      fuel_shock_pct: 25,
      pax_silica_grid_tap_pct: 0,
      pax_silica_peak_demand_mw: 3000,
      el_nino_hydro_derating_pct: 15,
      psa_hedging_coverage_pct: 75,
      iterations: 1000,
      seed: 42,
    });
    const fullGridTap = runDeterministicMacroStress({
      fuel_shock_pct: 25,
      pax_silica_grid_tap_pct: 100,
      pax_silica_peak_demand_mw: 3000,
      el_nino_hydro_derating_pct: 15,
      psa_hedging_coverage_pct: 75,
      iterations: 1000,
      seed: 42,
    });
    const highEstimate = runDeterministicMacroStress({
      fuel_shock_pct: 25,
      pax_silica_grid_tap_pct: 100,
      pax_silica_peak_demand_mw: 5000,
      el_nino_hydro_derating_pct: 15,
      psa_hedging_coverage_pct: 75,
      iterations: 1000,
      seed: 42,
    });

    expect(fullGridTap.pax_silica_draw_mw).toBe(3000);
    expect(highEstimate.pax_silica_draw_mw).toBe(5000);
    expect(highEstimate.safe_capex_ceiling_php).toBeLessThanOrEqual(fullGridTap.safe_capex_ceiling_php);
    expect(highEstimate.projected_reserve_margin_mw).toBeLessThan(fullGridTap.projected_reserve_margin_mw);
    expect(fullGridTap.projected_reserve_margin_mw).toBeLessThan(offGrid.projected_reserve_margin_mw);
    expect(fullGridTap.safe_capex_ceiling_php).toBeLessThan(offGrid.safe_capex_ceiling_php);
    expect(fullGridTap.grid_alert_status).not.toBe("NORMAL");
  });

  it("hashes passwords with salted scrypt and verifies timing-safe matches", () => {
    const hash = hashPassword("Blackstart!2026");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(verifyPassword("Blackstart!2026", hash)).toBe(true);
    expect(verifyPassword("WrongPassword!2026", hash)).toBe(false);
  });

  it("signs HMAC-SHA256 session tokens and rejects tampered payloads", async () => {
    const token = await signSessionToken({
      sub: "8b1e3c44-91a1-4f5b-b0f4-2135a4b10001",
      email: "ceo@meralco-blackstart.ph",
      fullName: "Elena Reyes-Santos",
      organizationId: DEFAULT_ORGANIZATION_ID,
      organizationName: "Meralco",
      role: "CEO Portfolio View",
      isOrgAdmin: true,
      emailVerified: true,
    });

    const verified = await verifySessionToken(token);
    expect(verified?.email).toBe("ceo@meralco-blackstart.ph");

    const tampered = `${token.slice(0, -4)}AAAA`;
    expect(await verifySessionToken(tampered)).toBeNull();
  });

  it("enforces sliding-window IP rate limits", () => {
    const key = "test-rate-limit-key";
    expect(checkRateLimit(key, 2, 10_000, 1000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 10_000, 2000).allowed).toBe(true);
    const blocked = checkRateLimit(key, 2, 10_000, 3000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });
});
