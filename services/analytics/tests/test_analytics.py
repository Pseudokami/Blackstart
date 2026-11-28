"""Pytest suite verifying BLACKSTART analytics, RA 10173 hashing, and CSV hardening."""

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
    body = response.json()
    assert body == {
        "service": "blackstart-analytics",
        "status": "ok",
        "posture": "read-only-air-gapped",
        "ot_write_commands_allowed": False,
    }


def test_csv_formula_injection_sanitization() -> None:
    cleaned, was_sanitized = sanitize_csv_cell('=HYPERLINK("http://evil.local","10042")')
    assert was_sanitized is True
    assert not cleaned.startswith(("=", "+", "-", "@"))

    for prefix in ("=", "+", "-", "@"):
        stripped, flag = sanitize_csv_cell(f"  {prefix}+PH-EC-10042")
        assert flag is True
        assert stripped == "PH-EC-10042"

    safe, safe_flag = sanitize_csv_cell("PH-EC-10042")
    assert safe_flag is False
    assert safe == "PH-EC-10042"


def test_ra10173_salted_sha256_hashing_is_deterministic_and_scoped() -> None:
    digest_a = hash_consumer_account("ph-ec-10042", SAMPLE_ORG_ID, SAMPLE_SALT)
    digest_b = hash_consumer_account("  PH-EC-10042 ", SAMPLE_ORG_ID, SAMPLE_SALT)
    digest_other_org = hash_consumer_account(
        "PH-EC-10042",
        "11111111-1111-1111-1111-111111111111",
        SAMPLE_SALT,
    )

    assert len(digest_a) == 64
    assert digest_a == digest_b
    assert digest_a != digest_other_org


def test_feeder_load_endpoint_rejects_raw_unhashed_accounts() -> None:
    response = client.post(
        "/v1/analytics/feeder-load",
        json={
            "organization_id": SAMPLE_ORG_ID,
            "records": [
                {
                    "account_hash": "RAW-ACCOUNT-10042",
                    "feeder_code": "FDR-01-NORTE",
                    "billing_period": "2026-11",
                    "kwh_consumed": 250.0,
                    "voltage_pu": 0.98,
                    "power_factor": 0.94,
                }
            ],
        },
    )
    assert response.status_code == 422


def test_feeder_load_analytics_computes_voltage_and_zscore_anomalies() -> None:
    accounts = [
        ("PH-101", "FDR-01-NORTE", 240.0, 0.985, 0.94),
        ("PH-102", "FDR-01-NORTE", 255.0, 0.980, 0.93),
        ("PH-103", "FDR-01-NORTE", 248.0, 0.990, 0.95),
        ("PH-104", "FDR-01-NORTE", 252.0, 0.982, 0.92),
        ("PH-105", "FDR-02-SUR", 245.0, 0.920, 0.81),
        ("PH-106", "FDR-02-SUR", 2100.0, 0.935, 0.84),
    ]
    records = [
        {
            "account_hash": hash_consumer_account(acct, SAMPLE_ORG_ID, SAMPLE_SALT),
            "feeder_code": feeder,
            "billing_period": "2026-11",
            "kwh_consumed": kwh,
            "voltage_pu": vpu,
            "power_factor": pf,
        }
        for acct, feeder, kwh, vpu, pf in accounts
    ]

    response = client.post(
        "/v1/analytics/feeder-load",
        json={"organization_id": SAMPLE_ORG_ID, "records": records},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["posture"] == "read-only-air-gapped"
    assert body["total_records"] == 6
    assert body["anomaly_count"] == 1

    feeders = {f["feeder_code"]: f for f in body["feeders"]}
    assert feeders["FDR-01-NORTE"]["status"] == "nominal"
    assert feeders["FDR-01-NORTE"]["undervoltage_count"] == 0
    assert feeders["FDR-02-SUR"]["status"] == "isolated"
    assert feeders["FDR-02-SUR"]["undervoltage_count"] == 2
    assert feeders["FDR-02-SUR"]["low_power_factor_count"] == 2
    assert feeders["FDR-02-SUR"]["anomaly_count"] == 1
