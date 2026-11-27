from __future__ import annotations

import uuid
from datetime import datetime, timezone

from eth_utils import keccak


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:20]}"


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def to_bytes32(identifier: str) -> bytes:
    """Deterministic on-chain identifier for a backend id."""
    return keccak(text=identifier)


def to_bytes32_hex(identifier: str) -> str:
    return "0x" + to_bytes32(identifier).hex()
