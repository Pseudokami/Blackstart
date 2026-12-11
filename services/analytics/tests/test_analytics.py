"""Pytest suite covering Blackstart ML disaggregation, Monte Carlo stress, and RA 10173."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app
from app.sanitizer import hash_consumer_account, sanitize_csv_cell

client = TestClient(app)

SAMPLE_ORG_ID = "3f2504e0-4f89-11d3-9a0c-0305e82c3301"
SAMPLE_SALT = "test-ec-tenant-salt-2026"


def test_health_enforces_read_only_air_gapped_posture() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {
        "service": "blackstart-analytics",
        "status": "ok",
        "posture": "read-only-air-gapped",
        "ot_write_commands_allowed": False,
        "timezone": "Asia/Manila",
    }


def test_csv_formula_injection_sanitization() -> None:
    cleaned, was_sanitized = sanitize_csv_cell('=HYPERLINK("http://evil.local","10042")')
    assert was_sanitized is True
    assert not cleaned.startswith(("=", "+", "-", "@"))


def test_ra10173_salted_sha256_hashing_and_rejection() -> None:
    digest = hash_consumer_account("PH-EC-10042", SAMPLE_ORG_ID, SAMPLE_SALT)
    assert len(digest) == 64

    bad_resp = client.post(
        "/analyze/feeders",
        json={
            "organization_id": SAMPLE_ORG_ID,
            "feeders": [
                {
                    "feeder_code": "SORECO-FDR-01",
                    "ec_code": "SORECO-II",
                    "erc_cap_pct": 10.25,
                    "energy_purchased_kwh": 1_200_000,
                    "energy_billed_kwh": 980_000,
                    "avg_voltage_pu": 0.94,
                    "avg_power_factor": 0.87,
                    "transformer_load_pct": 88.0,
                    "blended_cost_php_kwh": 7.85,
                }
            ],
            "hashed_accounts": [
                {
                    "account_hash": "RAW-UNHASHED-ACCOUNT",
                    "feeder_code": "SORECO-FDR-01",
                    "billing_period": "2026-11",
                    "kwh_consumed": 250.0,
                    "voltage_pu": 0.94,
                    "power_factor": 0.87,
                }
            ],
        },
    )
    assert bad_resp.status_code == 422


def test_feeder_disaggregation_and_under_95_confidence_gate_lock() -> None:
    sample_feeders = [
        {
            "feeder_code": f"SORECO-FDR-0{i}",
            "ec_code": "SORECO-II",
            "erc_cap_pct": 10.25,
            "energy_purchased_kwh": 1_100_000 + i * 50_000,
            "energy_billed_kwh": 900_000 + i * 35_000,
            "avg_voltage_pu": 0.98 - (i * 0.01),
            "avg_power_factor": 0.93 - (i * 0.015),
            "transformer_load_pct": 72.0 + (i * 6.0),
            "blended_cost_php_kwh": 7.85,
        }
        for i in range(1, 6)
    ]

    locked_resp = client.post(
        "/analyze/feeders",
        json={
            "organization_id": SAMPLE_ORG_ID,
            "data_confidence_score": 91.4,
            "contracted_target_dsl_pct": 19.0,
            "feeders": sample_feeders,
        },
    )
    assert locked_resp.status_code == 200
    locked_body = locked_resp.json()
    assert locked_body["tranche_gate_status"] == "GATE_LOCKED"
    assert "95.0%" in locked_body["tranche_gate_reason"]
    assert locked_body["total_monthly_bleed_php"] > 0.0
    assert len(locked_body["feeders"]) == 5


def test_macro_stress_pax_silica_0_vs_100_pct_tap() -> None:
    low_tap_resp = client.post(
        "/simulate/macro-stress",
        json={
            "fuel_shock_pct": 25.0,
            "pax_silica_grid_tap_pct": 0.0,
            "el_nino_hydro_derating_pct": 15.0,
            "psa_hedging_coverage_pct": 75.0,
            "iterations": 1000,
            "seed": 42,
        },
    )
    high_tap_resp = client.post(
        "/simulate/macro-stress",
        json={
            "fuel_shock_pct": 25.0,
            "pax_silica_grid_tap_pct": 100.0,
            "el_nino_hydro_derating_pct": 15.0,
            "psa_hedging_coverage_pct": 75.0,
            "iterations": 1000,
            "seed": 42,
        },
    )

    assert low_tap_resp.status_code == 200
    assert high_tap_resp.status_code == 200
    low_body = low_tap_resp.json()
    high_body = high_tap_resp.json()

    assert len(low_body["fan_series"]) == 12
    assert high_body["pax_silica_draw_mw"] == 3000.0
    assert high_body["projected_reserve_margin_mw"] < low_body["projected_reserve_margin_mw"]
    assert high_body["safe_capex_ceiling_php"] < low_body["safe_capex_ceiling_php"]
    assert high_body["grid_alert_status"] in ("YELLOW ALERT", "RED ALERT")
    assert high_body["ilp_dispatch_advisory_mw"] > 0.0


def test_macro_stress_pax_silica_5000_mw_high_estimate() -> None:
    base = {
        "fuel_shock_pct": 25.0,
        "pax_silica_grid_tap_pct": 100.0,
        "el_nino_hydro_derating_pct": 15.0,
        "psa_hedging_coverage_pct": 75.0,
        "iterations": 1000,
        "seed": 42,
    }
    spec_resp = client.post("/simulate/macro-stress", json=base)
    high_resp = client.post(
        "/simulate/macro-stress", json={**base, "pax_silica_peak_demand_mw": 5000.0}
    )

    assert spec_resp.status_code == 200
    assert high_resp.status_code == 200
    spec_body = spec_resp.json()
    high_body = high_resp.json()

    assert spec_body["pax_silica_draw_mw"] == 3000.0
    assert high_body["pax_silica_draw_mw"] == 5000.0
    assert high_body["projected_reserve_margin_mw"] < spec_body["projected_reserve_margin_mw"]
    assert high_body["safe_capex_ceiling_php"] <= spec_body["safe_capex_ceiling_php"]
