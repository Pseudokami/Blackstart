"""FastAPI 0.164.0 entrypoint for Blackstart read-only telemetry & macro stress engine."""

from __future__ import annotations

import hmac
from collections.abc import Awaitable, Callable

from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse

from app.analytics import compute_feeder_load_analytics
from app.config import load_settings
from app.ml_engine import run_isolation_forest_disaggregation, run_monte_carlo_macro_stress
from app.schemas import (
    FeederAnalysisRequest,
    FeederAnalysisResponse,
    FeederLoadRequest,
    FeederLoadResponse,
    HealthResponse,
    MacroStressRequest,
    MacroStressResponse,
)

settings = load_settings()

app = FastAPI(
    title="Blackstart Analytics Engine",
    version="0.2.0",
    description=(
        "Strictly read-only OT distribution telemetry, Isolation Forest, and Monte Carlo engine."
    ),
)


@app.middleware("http")
async def security_and_internal_auth_middleware(
    request: Request,
    call_next: Callable[[Request], Awaitable[Response]],
) -> Response:
    """Attach security headers and enforce optional internal service key on mutating calls."""
    if (
        settings.internal_api_key
        and request.url.path != "/health"
        and not hmac.compare_digest(
            request.headers.get("x-blackstart-internal-key", ""),
            settings.internal_api_key,
        )
    ):
        return JSONResponse(
            status_code=401,
            content={"detail": "Unauthorized internal service key"},
        )

    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-OT-Posture"] = "read-only-air-gapped"
    return response


@app.get("/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    """Return service health and confirm read-only air-gapped OT posture."""
    return HealthResponse()


@app.post("/analyze/feeders", response_model=FeederAnalysisResponse)
def analyze_feeders(payload: FeederAnalysisRequest) -> FeederAnalysisResponse:
    """Run Isolation Forest loss disaggregation, ERC bleed calculation, and tranche gate check."""
    return run_isolation_forest_disaggregation(payload)


@app.post("/simulate/macro-stress", response_model=MacroStressResponse)
def simulate_macro_stress(payload: MacroStressRequest) -> MacroStressResponse:
    """Execute 1,000-iteration vectorized Monte Carlo Luzon & Pax Silica stress simulation."""
    return run_monte_carlo_macro_stress(payload)


@app.post("/v1/analytics/feeder-load", response_model=FeederLoadResponse)
def analyze_feeder_load(payload: FeederLoadRequest) -> FeederLoadResponse:
    """Aggregate RA 10173 hashed metering records into per-feeder health summaries."""
    return compute_feeder_load_analytics(payload)
