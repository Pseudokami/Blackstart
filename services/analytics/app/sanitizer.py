"""CSV formula-injection hardening and RA 10173 consumer account hashing."""

from __future__ import annotations

import hashlib

FORMULA_INJECTION_PREFIXES = ("=", "+", "-", "@")


def sanitize_csv_cell(value: str) -> tuple[str, bool]:
    """Strip leading formula-injection triggers (=, +, -, @) and leading whitespace."""
    current = value.replace("\r", "").strip()
    sanitized = False

    while current:
        if current[0] in FORMULA_INJECTION_PREFIXES or current[0] in ("\t", "\n"):
            current = current[1:].lstrip()
            sanitized = True
        else:
            break

    return current, sanitized


def hash_consumer_account(account_number: str, organization_id: str, tenant_salt: str) -> str:
    """Compute RA 10173 compliant tenant-salted SHA-256 hex digest for an account number."""
    normalized_account = account_number.strip().upper()
    normalized_org = organization_id.strip().lower()
    if not normalized_account:
        raise ValueError("account_number cannot be empty")
    if not normalized_org:
        raise ValueError("organization_id cannot be empty")
    if not tenant_salt.strip():
        raise ValueError("tenant_salt cannot be empty")

    payload = f"{tenant_salt}:{normalized_org}:{normalized_account}".encode()
    return hashlib.sha256(payload).hexdigest()
