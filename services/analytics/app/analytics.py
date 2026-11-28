"""Feeder load aggregation and population z-score anomaly detection."""

from __future__ import annotations

import math
from collections import defaultdict
from typing import Literal

from app.schemas import (
    FeederLoadRequest,
    FeederLoadResponse,
    FeederMetricSummary,
    HashedMeteringRecord,
)


def _derive_feeder_status(
    undervoltage_count: int,
    low_pf_count: int,
    anomaly_count: int,
    total_records: int,
) -> Literal["nominal", "degraded", "isolated"]:
    if total_records == 0:
        return "isolated"
    fault_ratio = (undervoltage_count + anomaly_count) / total_records
    if fault_ratio >= 0.4 or undervoltage_count >= 3:
        return "isolated"
    if undervoltage_count > 0 or low_pf_count > 0 or anomaly_count > 0:
        return "degraded"
    return "nominal"


def compute_feeder_load_analytics(request: FeederLoadRequest) -> FeederLoadResponse:
    """Compute per-feeder energy, voltage quality, and load anomaly metrics."""
    records = request.records
    count = len(records)
    mean_kwh = sum(r.kwh_consumed for r in records) / count
    variance = sum((r.kwh_consumed - mean_kwh) ** 2 for r in records) / count
    std_dev = math.sqrt(variance)

    grouped: dict[str, list[tuple[HashedMeteringRecord, bool]]] = defaultdict(list)
    total_anomalies = 0

    for record in records:
        z_score = abs(record.kwh_consumed - mean_kwh) / std_dev if std_dev > 1e-9 else 0.0
        is_anomalous = z_score >= 2.0
        if is_anomalous:
            total_anomalies += 1
        grouped[record.feeder_code].append((record, is_anomalous))

    feeders: list[FeederMetricSummary] = []
    for feeder_code in sorted(grouped.keys()):
        items = grouped[feeder_code]
        feeder_count = len(items)
        feeder_kwh = sum(rec.kwh_consumed for rec, _ in items)
        mean_voltage = sum(rec.voltage_pu for rec, _ in items) / feeder_count
        mean_pf = sum(rec.power_factor for rec, _ in items) / feeder_count
        undervoltage = sum(1 for rec, _ in items if rec.voltage_pu < 0.95)
        low_pf = sum(1 for rec, _ in items if rec.power_factor < 0.85)
        feeder_anomalies = sum(1 for _, anomalous in items if anomalous)

        feeders.append(
            FeederMetricSummary(
                feeder_code=feeder_code,
                record_count=feeder_count,
                total_kwh=round(feeder_kwh, 3),
                mean_voltage_pu=round(mean_voltage, 4),
                mean_power_factor=round(mean_pf, 3),
                undervoltage_count=undervoltage,
                low_power_factor_count=low_pf,
                anomaly_count=feeder_anomalies,
                status=_derive_feeder_status(undervoltage, low_pf, feeder_anomalies, feeder_count),
            )
        )

    return FeederLoadResponse(
        organization_id=request.organization_id,
        total_records=count,
        total_kwh=round(sum(r.kwh_consumed for r in records), 3),
        anomaly_count=total_anomalies,
        feeders=feeders,
    )
