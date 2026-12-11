"""Strict Pydantic v2 schemas enforcing RA 10173 hashing and read-only OT posture."""

from __future__ import annotations

from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class HashedMeteringRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    account_hash: str = Field(pattern=r"^[0-9a-f]{64}$")
    feeder_code: str = Field(min_length=1, max_length=32)
    billing_period: str = Field(min_length=4, max_length=32)
    kwh_consumed: float = Field(ge=0.0)
    voltage_pu: float = Field(gt=0.0, le=2.0)
    power_factor: float = Field(ge=0.0, le=1.0)


class FeederTelemetryInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    feeder_code: str = Field(min_length=1, max_length=40)
    ec_code: str = Field(min_length=1, max_length=24)
    erc_cap_pct: float = Field(gt=0.0, le=30.0)
    energy_purchased_kwh: float = Field(gt=0.0)
    energy_billed_kwh: float = Field(ge=0.0)
    avg_voltage_pu: float = Field(gt=0.0, le=2.0)
    avg_power_factor: float = Field(ge=0.0, le=1.0)
    transformer_load_pct: float = Field(ge=0.0, le=200.0)
    blended_cost_php_kwh: float = Field(gt=0.0)


class FeederAnalysisRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    organization_id: UUID
    data_confidence_score: float = Field(ge=0.0, le=100.0, default=97.0)
    contracted_target_dsl_pct: float = Field(gt=0.0, le=30.0, default=12.0)
    feeders: list[FeederTelemetryInput] = Field(min_length=1, max_length=500)
    hashed_accounts: list[HashedMeteringRecord] = Field(default_factory=list, max_length=50_000)


class DisaggregatedFeederResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    feeder_code: str
    ec_code: str
    total_dsl_pct: float = Field(ge=0.0)
    technical_loss_pct: float = Field(ge=0.0)
    non_technical_loss_pct: float = Field(ge=0.0)
    erc_cap_pct: float = Field(gt=0.0)
    excess_loss_pct: float = Field(ge=0.0)
    monthly_unrecovered_bleed_php: float = Field(ge=0.0)
    isolation_forest_score: float
    is_anomalous: bool
    dominant_driver: Literal["TECHNICAL_OVERLOAD", "NON_TECHNICAL_PILFERAGE", "WITHIN_ERC_CAP"]


class FeederAnalysisResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    organization_id: UUID
    posture: Literal["read-only-air-gapped"] = "read-only-air-gapped"
    data_confidence_score: float
    portfolio_dsl_pct: float
    total_monthly_bleed_php: float
    tranche_gate_status: Literal["ELIGIBLE", "GATE_LOCKED"]
    tranche_gate_reason: str
    hashed_account_count: int = Field(ge=0)
    feeders: list[DisaggregatedFeederResult]


class MacroStressRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    fuel_shock_pct: float = Field(ge=-10.0, le=80.0, default=18.0)
    pax_silica_grid_tap_pct: float = Field(ge=0.0, le=100.0, default=35.0)
    # Spec PDF: 3 GW; Go-to-Market memo: several thousand MW, one estimate >= 5,000 MW.
    pax_silica_peak_demand_mw: float = Field(ge=1000.0, le=6000.0, default=3000.0)
    el_nino_hydro_derating_pct: float = Field(ge=0.0, le=45.0, default=15.0)
    psa_hedging_coverage_pct: float = Field(ge=40.0, le=95.0, default=75.0)
    iterations: int = Field(ge=100, le=5000, default=1000)
    seed: int = Field(default=42)


class MacroMonthPoint(BaseModel):
    model_config = ConfigDict(extra="forbid")

    month_label: str
    p10_liquidity_php_b: float
    p50_liquidity_php_b: float
    p90_liquidity_php_b: float
    projected_wesm_php_kwh: float
    projected_reserve_margin_mw: float


class MacroStressResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    posture: Literal["read-only-air-gapped"] = "read-only-air-gapped"
    timezone: Literal["Asia/Manila"] = "Asia/Manila"
    iterations: int
    safe_capex_ceiling_php: float = Field(ge=0.0)
    capex_p10_php: float = Field(ge=0.0)
    capex_p50_php: float = Field(ge=0.0)
    capex_p90_php: float = Field(ge=0.0)
    projected_reserve_margin_mw: float
    wesm_projected_php_kwh: float = Field(ge=0.0)
    pax_silica_draw_mw: float = Field(ge=0.0)
    grid_alert_status: Literal["NORMAL", "YELLOW ALERT", "RED ALERT"]
    ilp_dispatch_advisory_mw: float = Field(ge=0.0)
    fan_series: list[MacroMonthPoint]


class FeederLoadRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    organization_id: UUID
    records: list[HashedMeteringRecord] = Field(min_length=1, max_length=50_000)


class FeederMetricSummary(BaseModel):
    model_config = ConfigDict(extra="forbid")

    feeder_code: str
    record_count: int = Field(ge=0)
    total_kwh: float = Field(ge=0.0)
    mean_voltage_pu: float = Field(gt=0.0)
    mean_power_factor: float = Field(ge=0.0, le=1.0)
    undervoltage_count: int = Field(ge=0)
    low_power_factor_count: int = Field(ge=0)
    anomaly_count: int = Field(ge=0)
    status: Literal["nominal", "degraded", "isolated"]


class FeederLoadResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    organization_id: UUID
    posture: Literal["read-only-air-gapped"] = "read-only-air-gapped"
    total_records: int = Field(ge=0)
    total_kwh: float = Field(ge=0.0)
    anomaly_count: int = Field(ge=0)
    feeders: list[FeederMetricSummary]


class HealthResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    service: Literal["blackstart-analytics"] = "blackstart-analytics"
    status: Literal["ok"] = "ok"
    posture: Literal["read-only-air-gapped"] = "read-only-air-gapped"
    ot_write_commands_allowed: Literal[False] = False
    timezone: Literal["Asia/Manila"] = "Asia/Manila"
