"""Shared status enums. These values are the integration contract with VS-FE-001."""
from __future__ import annotations

from enum import Enum


class Role(str, Enum):
    developer = "developer"
    admin = "admin"


class AgentStatus(str, Enum):
    pending = "pending"
    active = "active"
    suspended = "suspended"
    inactive = "inactive"


class TaskStatus(str, Enum):
    requested = "requested"
    accepted = "accepted"
    in_progress = "in_progress"
    submitted = "submitted"
    verified = "verified"
    settled = "settled"
    rejected = "rejected"
    disputed = "disputed"
    refunded = "refunded"
    resolved = "resolved"
    expired = "expired"
    cancelled = "cancelled"


class EscrowStatus(str, Enum):
    CREATED = "CREATED"
    FUNDED = "FUNDED"
    TASK_IN_PROGRESS = "TASK_IN_PROGRESS"
    AWAITING_VERIFICATION = "AWAITING_VERIFICATION"
    VERIFIED = "VERIFIED"
    SETTLEMENT_AUTHORIZED = "SETTLEMENT_AUTHORIZED"
    RELEASED = "RELEASED"
    REJECTED = "REJECTED"
    DISPUTED = "DISPUTED"
    RESOLUTION = "RESOLUTION"
    REFUNDED = "REFUNDED"
    CANCELLED = "CANCELLED"


class PaymentMode(str, Enum):
    fixed = "fixed"
    stream = "stream"


class StreamStatus(str, Enum):
    active = "active"
    paused = "paused"
    limit_reached = "limit_reached"
    stopped = "stopped"


class LedgerEventType(str, Enum):
    usage = "usage"
    settlement = "settlement"
    adjustment = "adjustment"


class VerificationStatus(str, Enum):
    pending = "pending"
    verified = "verified"
    rejected = "rejected"
    expired = "expired"
    disputed = "disputed"


class VerificationMethod(str, Enum):
    deterministic = "deterministic"
    payer_approval = "payer_approval"
    tee = "tee"  # future extension
    zktls = "zktls"  # future extension


class TxStatus(str, Enum):
    submitted = "submitted"
    pending = "pending"
    confirmed = "confirmed"
    failed = "failed"


class DisputeStatus(str, Enum):
    open = "open"
    resolved = "resolved"


# Mirrors EscrowManager.Status ordering on-chain (uint8).
ESCROW_STATUS_BY_CHAIN_INDEX = {
    1: EscrowStatus.CREATED,
    2: EscrowStatus.FUNDED,
    3: EscrowStatus.TASK_IN_PROGRESS,
    4: EscrowStatus.AWAITING_VERIFICATION,
    5: EscrowStatus.VERIFIED,
    6: EscrowStatus.SETTLEMENT_AUTHORIZED,
    7: EscrowStatus.RELEASED,
    8: EscrowStatus.REJECTED,
    9: EscrowStatus.DISPUTED,
    10: EscrowStatus.RESOLUTION,
    11: EscrowStatus.REFUNDED,
    12: EscrowStatus.CANCELLED,
}

# Event names pushed over WebSockets (must match VS-FE-001).
WS_AGENT_STATUS_CHANGED = "agent.status_changed"
WS_STREAM_STARTED = "stream.started"
WS_STREAM_UPDATED = "stream.updated"
WS_STREAM_STOPPED = "stream.stopped"
WS_ESCROW_CREATED = "escrow.created"
WS_ESCROW_RELEASED = "escrow.released"
WS_ESCROW_REFUNDED = "escrow.refunded"
WS_VERIFICATION_COMPLETED = "verification.completed"
WS_TRANSACTION_CONFIRMED = "transaction.confirmed"
WS_TRANSACTION_FAILED = "transaction.failed"
