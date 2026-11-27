"""ORM models for the tables in VS-BE-001 section 11 (plus the supporting tables noted inline)."""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    event,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base
from app.models.enums import (
    AgentStatus,
    DisputeStatus,
    EscrowStatus,
    PaymentMode,
    Role,
    StreamStatus,
    TaskStatus,
    TxStatus,
    VerificationStatus,
)
from app.models.types import JSONType, UTCDateTime, Wei
from app.utils.ids import utcnow


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(20), default=Role.developer.value)
    notification_prefs: Mapped[dict] = mapped_column(JSONType, default=dict)  # {"muted": ["transaction.confirmed", ...]}
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class Wallet(Base):
    __tablename__ = "wallets"
    __table_args__ = (UniqueConstraint("address", "chain_id", name="uq_wallet_address_chain"),)
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    address: Mapped[str] = mapped_column(String(42), index=True)  # EIP-55 checksummed
    chain_id: Mapped[int] = mapped_column(BigInteger)
    verified_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class WalletChallenge(Base):
    """Supporting table: single-use signing nonces (replay protection)."""

    __tablename__ = "wallet_challenges"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    address: Mapped[str] = mapped_column(String(42))
    chain_id: Mapped[int] = mapped_column(BigInteger)
    nonce: Mapped[str] = mapped_column(String(64), unique=True)
    message: Mapped[str] = mapped_column(Text)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime)
    used_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class Agent(Base):
    __tablename__ = "agents"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(Text, default="")
    category: Mapped[str] = mapped_column(String(80), index=True)
    endpoint: Mapped[str | None] = mapped_column(String(500), nullable=True)
    wallet_address: Mapped[str] = mapped_column(String(42), index=True)
    pricing_model: Mapped[dict] = mapped_column(JSONType, default=dict)
    spending_permissions: Mapped[dict] = mapped_column(JSONType, default=dict)
    status: Mapped[str] = mapped_column(String(20), default=AgentStatus.pending.value, index=True)
    api_key_hash: Mapped[str | None] = mapped_column(String(64), unique=True, nullable=True)
    api_key_prefix: Mapped[str | None] = mapped_column(String(16), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)

    owner: Mapped[User] = relationship()


class Task(Base):
    __tablename__ = "tasks"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    request_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    created_by: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    payer_agent_id: Mapped[str] = mapped_column(ForeignKey("agents.id"), index=True)
    provider_agent_id: Mapped[str] = mapped_column(ForeignKey("agents.id"), index=True)
    service_type: Mapped[str] = mapped_column(String(80), index=True)
    budget: Mapped[int] = mapped_column(Wei)
    currency: Mapped[str] = mapped_column(String(10))
    status: Mapped[str] = mapped_column(String(20), default=TaskStatus.requested.value, index=True)
    payment_mode: Mapped[str] = mapped_column(String(10), default=PaymentMode.fixed.value)
    deadline: Mapped[datetime] = mapped_column(UTCDateTime)
    verification_required: Mapped[bool] = mapped_column(Boolean, default=True)
    verification_spec: Mapped[dict] = mapped_column(JSONType, default=dict)
    input: Mapped[dict] = mapped_column(JSONType, default=dict)
    execution_id: Mapped[str | None] = mapped_column(String(40), nullable=True)
    result: Mapped[dict | None] = mapped_column(JSONType, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    accepted_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)

    __table_args__ = (UniqueConstraint("created_by", "request_id", name="uq_task_request_id"),)


class Escrow(Base):
    __tablename__ = "escrows"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    task_id: Mapped[str] = mapped_column(ForeignKey("tasks.id"), unique=True)
    contract_address: Mapped[str] = mapped_column(String(42))
    chain_id: Mapped[int] = mapped_column(BigInteger)
    onchain_id: Mapped[str] = mapped_column(String(66), unique=True)
    payer_wallet: Mapped[str] = mapped_column(String(42))
    provider_wallet: Mapped[str] = mapped_column(String(42))
    currency: Mapped[str] = mapped_column(String(10))
    token_address: Mapped[str | None] = mapped_column(String(42), nullable=True)  # None = native coin
    deposit_amount: Mapped[int] = mapped_column(Wei)
    released_amount: Mapped[int] = mapped_column(Wei, default=0)
    refunded_amount: Mapped[int] = mapped_column(Wei, default=0)
    payment_mode: Mapped[str] = mapped_column(String(10), default=PaymentMode.fixed.value)
    deadline: Mapped[datetime] = mapped_column(UTCDateTime)
    status: Mapped[str] = mapped_column(String(30), default=EscrowStatus.CREATED.value, index=True)
    chain_seq: Mapped[int] = mapped_column(BigInteger, default=0)  # last applied chain event ordinal
    rejected_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)

    task: Mapped[Task] = relationship()


class PaymentStream(Base):
    __tablename__ = "payment_streams"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    escrow_id: Mapped[str] = mapped_column(ForeignKey("escrows.id"), index=True)
    onchain_id: Mapped[str] = mapped_column(String(66), unique=True)
    payer_agent_id: Mapped[str] = mapped_column(ForeignKey("agents.id"))
    provider_agent_id: Mapped[str] = mapped_column(ForeignKey("agents.id"))
    unit: Mapped[str] = mapped_column(String(30), default="second")
    rate: Mapped[int] = mapped_column(Wei, default=0)  # base units per `unit`
    unit_prices: Mapped[dict] = mapped_column(JSONType, default=dict)  # resource -> base units per unit
    authorized_limit: Mapped[int] = mapped_column(Wei)
    consumed_amount: Mapped[int] = mapped_column(Wei, default=0)
    settled_amount: Mapped[int] = mapped_column(Wei, default=0)
    settlement_nonce: Mapped[int] = mapped_column(Integer, default=0)
    pending_checkpoint: Mapped[int | None] = mapped_column(Integer, nullable=True)
    currency: Mapped[str] = mapped_column(String(10))
    status: Mapped[str] = mapped_column(String(20), default=StreamStatus.active.value, index=True)
    version: Mapped[int] = mapped_column(Integer, default=0)
    started_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    stopped_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    expires_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)  # optional duration cap


class PaymentLedger(Base):
    """Append-only. Corrections are compensating entries (event_type='adjustment')."""

    __tablename__ = "payment_ledger"
    __table_args__ = (UniqueConstraint("stream_id", "idempotency_key", name="uq_ledger_idempotency"),)
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    stream_id: Mapped[str] = mapped_column(ForeignKey("payment_streams.id"), index=True)
    event_type: Mapped[str] = mapped_column(String(20))
    amount: Mapped[int] = mapped_column(Wei)
    quantity: Mapped[str | None] = mapped_column(String(64), nullable=True)
    resource: Mapped[str | None] = mapped_column(String(80), nullable=True)
    idempotency_key: Mapped[str] = mapped_column(String(120))
    meta: Mapped[dict] = mapped_column(JSONType, default=dict)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class Verification(Base):
    __tablename__ = "verifications"
    __table_args__ = (UniqueConstraint("task_id", "execution_id", name="uq_verification_task_execution"),)
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    task_id: Mapped[str] = mapped_column(ForeignKey("tasks.id"), index=True)
    execution_id: Mapped[str] = mapped_column(String(40))
    method: Mapped[str] = mapped_column(String(20))
    artifact_hash: Mapped[str | None] = mapped_column(String(66), nullable=True, index=True)
    evidence_reference: Mapped[str | None] = mapped_column(String(66), unique=True, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default=VerificationStatus.pending.value)
    result: Mapped[dict] = mapped_column(JSONType, default=dict)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    verified_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)


class Transaction(Base):
    __tablename__ = "transactions"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    escrow_id: Mapped[str | None] = mapped_column(ForeignKey("escrows.id"), nullable=True, index=True)
    resource_type: Mapped[str | None] = mapped_column(String(30), nullable=True)
    resource_id: Mapped[str | None] = mapped_column(String(40), nullable=True)
    transaction_hash: Mapped[str | None] = mapped_column(String(66), nullable=True, index=True)
    chain_id: Mapped[int] = mapped_column(BigInteger)
    transaction_type: Mapped[str] = mapped_column(String(40))
    amount: Mapped[int | None] = mapped_column(Wei, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default=TxStatus.submitted.value, index=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    block_number: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    audience: Mapped[list] = mapped_column(JSONType, default=list)  # user ids to notify
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)


class Dispute(Base):
    __tablename__ = "disputes"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    task_id: Mapped[str] = mapped_column(ForeignKey("tasks.id"), index=True)
    escrow_id: Mapped[str] = mapped_column(ForeignKey("escrows.id"), index=True)
    opened_by: Mapped[str] = mapped_column(ForeignKey("users.id"))
    reason: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20), default=DisputeStatus.open.value)
    resolution: Mapped[dict | None] = mapped_column(JSONType, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    resolved_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)


class AuditLog(Base):
    """Append-only."""

    __tablename__ = "audit_logs"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    actor_id: Mapped[str | None] = mapped_column(String(40), nullable=True, index=True)
    action: Mapped[str] = mapped_column(String(80), index=True)
    resource_type: Mapped[str] = mapped_column(String(40))
    resource_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    meta: Mapped[dict] = mapped_column(JSONType, default=dict)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class ChainEvent(Base):
    """Supporting table: raw contract logs with confirmation / dedup tracking."""

    __tablename__ = "chain_events"
    __table_args__ = (
        UniqueConstraint("transaction_hash", "log_index", name="uq_chain_event_log"),
        Index("ix_chain_events_status_block", "status", "block_number"),
    )
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    transaction_hash: Mapped[str] = mapped_column(String(66), index=True)
    log_index: Mapped[int] = mapped_column(Integer)
    block_number: Mapped[int] = mapped_column(BigInteger)
    block_hash: Mapped[str] = mapped_column(String(66))
    contract: Mapped[str] = mapped_column(String(30))
    event_name: Mapped[str] = mapped_column(String(60))
    args: Mapped[dict] = mapped_column(JSONType, default=dict)
    status: Mapped[str] = mapped_column(String(12), default="pending")  # pending | applied
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    applied_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)


class SyncState(Base):
    __tablename__ = "sync_state"
    key: Mapped[str] = mapped_column(String(60), primary_key=True)
    value: Mapped[int] = mapped_column(BigInteger, default=0)


class IdempotencyRecord(Base):
    """Supporting table: stored responses for Idempotency-Key replay protection."""

    __tablename__ = "idempotency_keys"
    __table_args__ = (UniqueConstraint("scope", "key", name="uq_idempotency_scope_key"),)
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    scope: Mapped[str] = mapped_column(String(64))
    key: Mapped[str] = mapped_column(String(120))
    request_hash: Mapped[str] = mapped_column(String(64))
    status_code: Mapped[int | None] = mapped_column(Integer, nullable=True)
    response_body: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class Notification(Base):
    """Persisted in-app notifications (same events that go over the WebSocket)."""

    __tablename__ = "notifications"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    type: Mapped[str] = mapped_column(String(60))
    resource_id: Mapped[str] = mapped_column(String(80))
    status: Mapped[str | None] = mapped_column(String(40), nullable=True)
    data: Mapped[dict] = mapped_column(JSONType, default=dict)
    read_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, index=True)


class Webhook(Base):
    __tablename__ = "webhooks"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    url: Mapped[str] = mapped_column(String(500))
    events: Mapped[list] = mapped_column(JSONType, default=list)  # ["*"] or event type names
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class WebhookDelivery(Base):
    __tablename__ = "webhook_deliveries"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    webhook_id: Mapped[str] = mapped_column(ForeignKey("webhooks.id"), index=True)
    event_id: Mapped[str] = mapped_column(String(40))
    event_type: Mapped[str] = mapped_column(String(60))
    status_code: Mapped[int | None] = mapped_column(Integer, nullable=True)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    success: Mapped[bool] = mapped_column(Boolean, default=False)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, index=True)


# --- Append-only enforcement ---------------------------------------------------------

def _forbid(*_args, **_kw):
    raise RuntimeError("append-only table: use compensating entries instead of UPDATE/DELETE")


for _model in (PaymentLedger, AuditLog):
    event.listen(_model, "before_update", _forbid)
    event.listen(_model, "before_delete", _forbid)
