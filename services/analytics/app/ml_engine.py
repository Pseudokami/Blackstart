"""Vectorized Monte Carlo macro stress simulator and Isolation Forest feeder disaggregation."""

from __future__ import annotations

import numpy as np
from sklearn.ensemble import IsolationForest

from app.schemas import (
    DisaggregatedFeederResult,
    FeederAnalysisRequest,
    FeederAnalysisResponse,
    MacroMonthPoint,
    MacroStressRequest,
    MacroStressResponse,
)

# Drag coefficients were calibrated against a 3 GW Pax Silica draw; larger draws scale linearly.
PAX_SILICA_REFERENCE_MW = 3000.0

MONTH_LABELS = [
    "Dec 2026",
    "Jan 2027",
    "Feb 2027",
    "Mar 2027",
    "Apr 2027",
    "May 2027",
    "Jun 2027",
    "Jul 2027",
    "Aug 2027",
    "Sep 2027",
    "Oct 2027",
    "Nov 2027",
]


def run_isolation_forest_disaggregation(request: FeederAnalysisRequest) -> FeederAnalysisResponse:
    """Disaggregate total DSL into Technical vs Non-Technical losses using IsolationForest."""
    feeders = request.feeders
    feature_rows: list[list[float]] = []
    dsl_values: list[float] = []
    tech_values: list[float] = []
    nontech_values: list[float] = []
    bleed_values: list[float] = []

    for feeder in feeders:
        total_dsl = max(
            0.0,
            ((feeder.energy_purchased_kwh - feeder.energy_billed_kwh) / feeder.energy_purchased_kwh)
            * 100.0,
        )
        # Physics-grounded technical loss estimator from voltage sag, PF degradation, & tx loading
        voltage_sag = max(0.0, 1.0 - feeder.avg_voltage_pu) * 42.0
        pf_penalty = max(0.0, 0.96 - feeder.avg_power_factor) * 18.0
        load_component = 2.8 + (feeder.transformer_load_pct / 100.0) * 3.1
        technical_loss = min(total_dsl, max(1.8, load_component + voltage_sag + pf_penalty))
        non_technical_loss = max(0.0, total_dsl - technical_loss)

        excess_loss = max(0.0, total_dsl - feeder.erc_cap_pct)
        monthly_bleed_php = (
            (excess_loss / 100.0) * feeder.energy_purchased_kwh * feeder.blended_cost_php_kwh
        )

        dsl_values.append(total_dsl)
        tech_values.append(technical_loss)
        nontech_values.append(non_technical_loss)
        bleed_values.append(monthly_bleed_php)

        feature_rows.append(
            [
                total_dsl,
                non_technical_loss,
                feeder.avg_voltage_pu,
                feeder.avg_power_factor,
                feeder.transformer_load_pct,
            ]
        )

    features = np.array(feature_rows, dtype=np.float64)
    if len(feeders) >= 4:
        model = IsolationForest(contamination=0.22, random_state=42)
        predictions = model.fit_predict(features)
        scores = model.decision_function(features)
    else:
        pairs = list(zip(dsl_values, feeders, strict=True))
        predictions = np.array([-1 if d > f.erc_cap_pct + 4.0 else 1 for d, f in pairs])
        scores = np.array([-(d - f.erc_cap_pct) / 20.0 for d, f in pairs])

    results: list[DisaggregatedFeederResult] = []
    for idx, feeder in enumerate(feeders):
        total_dsl = dsl_values[idx]
        tech = tech_values[idx]
        nontech = nontech_values[idx]
        excess = max(0.0, total_dsl - feeder.erc_cap_pct)
        bleed = bleed_values[idx]
        is_anomalous = bool(predictions[idx] == -1 or excess >= 4.0)

        if excess <= 0.0:
            driver = "WITHIN_ERC_CAP"
        elif nontech >= tech:
            driver = "NON_TECHNICAL_PILFERAGE"
        else:
            driver = "TECHNICAL_OVERLOAD"

        results.append(
            DisaggregatedFeederResult(
                feeder_code=feeder.feeder_code,
                ec_code=feeder.ec_code,
                total_dsl_pct=round(total_dsl, 2),
                technical_loss_pct=round(tech, 2),
                non_technical_loss_pct=round(nontech, 2),
                erc_cap_pct=round(feeder.erc_cap_pct, 2),
                excess_loss_pct=round(excess, 2),
                monthly_unrecovered_bleed_php=round(bleed, 2),
                isolation_forest_score=round(float(scores[idx]), 4),
                is_anomalous=is_anomalous,
                dominant_driver=driver,
            )
        )

    results.sort(key=lambda item: item.monthly_unrecovered_bleed_php, reverse=True)

    total_purchased = sum(f.energy_purchased_kwh for f in feeders)
    total_billed = sum(f.energy_billed_kwh for f in feeders)
    portfolio_dsl = max(0.0, ((total_purchased - total_billed) / total_purchased) * 100.0)
    total_bleed = sum(item.monthly_unrecovered_bleed_php for item in results)

    if request.data_confidence_score < 95.0:
        gate_status = "GATE_LOCKED"
        gate_reason = (
            f"Automated Gate Lock: Data Confidence Score {request.data_confidence_score:.1f}% "
            "is below mandatory 95.0% audit threshold."
        )
    elif portfolio_dsl > request.contracted_target_dsl_pct:
        gate_status = "GATE_LOCKED"
        gate_reason = (
            f"Automated Gate Lock: Portfolio DSL {portfolio_dsl:.2f}% exceeds contracted "
            f"tranche threshold {request.contracted_target_dsl_pct:.2f}%."
        )
    else:
        gate_status = "ELIGIBLE"
        gate_reason = "Tranche milestone satisfied: confidence >= 95.0% and DSL within target."

    return FeederAnalysisResponse(
        organization_id=request.organization_id,
        data_confidence_score=round(request.data_confidence_score, 2),
        portfolio_dsl_pct=round(portfolio_dsl, 2),
        total_monthly_bleed_php=round(total_bleed, 2),
        tranche_gate_status=gate_status,
        tranche_gate_reason=gate_reason,
        hashed_account_count=len(request.hashed_accounts),
        feeders=results,
    )


def run_monte_carlo_macro_stress(request: MacroStressRequest) -> MacroStressResponse:
    """1,000-iteration vectorized NumPy Monte Carlo simulator for Luzon & DU CAPEX capacity."""
    rng = np.random.default_rng(request.seed)
    n_iter = request.iterations
    n_months = 12

    # Base DU liquidity buffer (PHP 24.5B) & core Luzon reserve margin (2,150 MW)
    base_liquidity_php_b = 24.5
    pax_silica_draw_mw = request.pax_silica_peak_demand_mw * (
        request.pax_silica_grid_tap_pct / 100.0
    )
    hydro_derate_mw = 1350.0 * (request.el_nino_hydro_derating_pct / 100.0)
    unhedged_ratio = 1.0 - (request.psa_hedging_coverage_pct / 100.0)
    fuel_factor = max(0.0, request.fuel_shock_pct) / 100.0

    # Seasonal summer peak (Mar-Jun = indices 3..6) compresses Luzon reserve margin
    seasonal_load_mw = np.array(
        [0, 60, 180, 420, 640, 690, 460, 210, 150, 110, 80, 40], dtype=np.float64
    )

    # Vectorized stochastic draws across iterations x months
    outage_noise_mw = rng.normal(loc=0.0, scale=185.0, size=(n_iter, n_months))
    wesm_volatility = rng.lognormal(mean=0.0, sigma=0.22, size=(n_iter, n_months))

    reserve_paths_mw = (
        2150.0
        - (pax_silica_draw_mw * 0.56)
        - hydro_derate_mw
        - seasonal_load_mw[None, :]
        + outage_noise_mw
    )

    scarcity_adder = np.maximum(0.0, (950.0 - reserve_paths_mw) / 220.0) * 1.95
    wesm_paths = (
        (5.65 * (1.0 + fuel_factor * 0.58) + scarcity_adder)
        * wesm_volatility
    )

    # Monthly working capital drag from unhedged fuel/WESM exposure + grid tightening
    monthly_drag_php_b = (
        unhedged_ratio * (wesm_paths - 5.20) * 0.42
        + (pax_silica_draw_mw / PAX_SILICA_REFERENCE_MW) * 0.34
        + (hydro_derate_mw / 1350.0) * 0.22
    )
    cumulative_drag = np.cumsum(np.maximum(0.0, monthly_drag_php_b), axis=1)
    liquidity_paths_php_b = np.maximum(2.5, base_liquidity_php_b - cumulative_drag * 0.52)

    fan_series: list[MacroMonthPoint] = []
    for m_idx, label in enumerate(MONTH_LABELS):
        col = liquidity_paths_php_b[:, m_idx]
        p10, p50, p90 = np.percentile(col, [10, 50, 90])
        fan_series.append(
            MacroMonthPoint(
                month_label=label,
                p10_liquidity_php_b=round(float(p10), 2),
                p50_liquidity_php_b=round(float(p50), 2),
                p90_liquidity_php_b=round(float(p90), 2),
                projected_wesm_php_kwh=round(float(np.mean(wesm_paths[:, m_idx])), 2),
                projected_reserve_margin_mw=round(float(np.mean(reserve_paths_mw[:, m_idx])), 1),
            )
        )

    # Safe Provincial CAPEX Ceiling = 22% of terminal liquidity reserve above PHP 8.0B floor
    terminal_col = liquidity_paths_php_b[:, -1]
    capex_p10_b, capex_p50_b, capex_p90_b = np.percentile(
        np.maximum(0.35, (terminal_col - 8.0) * 0.24), [10, 50, 90]
    )

    min_reserve_mw = float(np.min(np.mean(reserve_paths_mw, axis=0)))
    peak_wesm = float(np.max(np.mean(wesm_paths, axis=0)))

    if min_reserve_mw < 250.0:
        alert_status = "RED ALERT"
        ilp_advisory_mw = round(max(150.0, 450.0 - min_reserve_mw), 1)
    elif min_reserve_mw < 650.0:
        alert_status = "YELLOW ALERT"
        ilp_advisory_mw = round(max(60.0, 650.0 - min_reserve_mw) * 0.5, 1)
    else:
        alert_status = "NORMAL"
        ilp_advisory_mw = 0.0

    return MacroStressResponse(
        iterations=n_iter,
        safe_capex_ceiling_php=round(float(capex_p50_b) * 1_000_000_000.0, 0),
        capex_p10_php=round(float(capex_p10_b) * 1_000_000_000.0, 0),
        capex_p50_php=round(float(capex_p50_b) * 1_000_000_000.0, 0),
        capex_p90_php=round(float(capex_p90_b) * 1_000_000_000.0, 0),
        projected_reserve_margin_mw=round(min_reserve_mw, 1),
        wesm_projected_php_kwh=round(peak_wesm, 2),
        pax_silica_draw_mw=round(pax_silica_draw_mw, 1),
        grid_alert_status=alert_status,
        ilp_dispatch_advisory_mw=ilp_advisory_mw,
        fan_series=fan_series,
    )
