"""Fail-fast Pydantic environment settings for the Blackstart analytics engine."""

from __future__ import annotations

import os

from pydantic import BaseModel, ConfigDict, Field


class AnalyticsSettings(BaseModel):
    model_config = ConfigDict(extra="forbid")

    tz: str = Field(default="Asia/Manila", min_length=1)
    tenant_salt: str = Field(default="blackstart-local-dev-salt", min_length=8)
    internal_api_key: str = Field(default="")
    posture: str = Field(default="read-only-air-gapped")


def load_settings() -> AnalyticsSettings:
    """Validate and return runtime configuration at startup."""
    return AnalyticsSettings(
        tz=os.environ.get("TZ", "Asia/Manila"),
        tenant_salt=os.environ.get("BLACKSTART_TENANT_SALT", "blackstart-local-dev-salt"),
        internal_api_key=os.environ.get("BLACKSTART_INTERNAL_API_KEY", ""),
    )
