"""FastAPI 0.164.0 entrypoint for BLACKSTART read-only telemetry analytics."""

from __future__ import annotations

from fastapi import FastAPI

from app.analytics import compute_feeder_load_analytics
from app.schemas import FeederLoadRequest, FeederLoadResponse, HealthResponse

app = FastAPI(
    title="BLACKSTART Analytics Engine",
    version="0.1.0",
    description="Strictly read-only OT distribution telemetry analytics service.",
)


@app.get("/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    """Return service health and confirm read-only air-gapped OT posture."""
    return HealthResponse()


@app.post("/v1/analytics/feeder-load", response_model=FeederLoadResponse)
def analyze_feeder_load(payload: FeederLoadRequest) -> FeederLoadResponse:
    """Aggregate RA 10173 hashed metering records into per-feeder health summaries."""
    return compute_feeder_load_analytics(payload)
