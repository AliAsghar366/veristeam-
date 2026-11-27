from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import Field

from app.schemas.common import Amount, Schema


class StreamCreate(Schema):
    escrow_id: str
    authorized_limit: Amount
    unit: str = Field(default="second", max_length=30)
    rate: Amount | None = None  # per unit
    unit_prices: dict[str, Amount] = Field(default_factory=dict)  # resource-based billing
    duration_seconds: int | None = Field(default=None, ge=60, le=30 * 86400)  # optional hard time cap


class UsageIn(Schema):
    event_id: str = Field(min_length=1, max_length=120)  # globally unique per stream -> idempotent
    quantity: Amount | None = None  # time-based: units x rate
    resources: dict[str, Amount] = Field(default_factory=dict)  # resource-based: sum(resource_i x price_i)
    timestamp: datetime | None = None


class StreamOut(Schema):
    id: str
    escrow_id: str
    payer_agent_id: str
    provider_agent_id: str
    currency: str
    unit: str
    rate: str
    unit_prices: dict[str, str]
    authorized_limit: str
    consumed_amount: str
    settled_amount: str
    remaining_amount: str
    unsettled_amount: str
    settlement_nonce: int
    status: str
    version: int
    started_at: str
    stopped_at: str | None
    expires_at: str | None = None


class UsageOut(Schema):
    stream: StreamOut
    amount: str
    duplicate: bool


class LedgerEntryOut(Schema):
    id: str
    stream_id: str
    event_type: str
    amount: str
    quantity: str | None
    resource: str | None
    idempotency_key: str
    meta: dict[str, Any]
    created_at: str


class SettleOut(Schema):
    stream: StreamOut
    transaction: Any | None = None
