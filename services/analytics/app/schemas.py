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
