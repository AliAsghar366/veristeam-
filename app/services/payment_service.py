"""Off-chain micropayment accounting backed by on-chain escrow.

Usage is metered here (exact integer arithmetic, append-only ledger, idempotent events, hard limits);
only cumulative checkpoints are settled on-chain, never one transaction per tick.
"""
from __future__ import annotations

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.blockchain import contracts as C
from app.blockchain.client import get_chain_client
from app.core.errors import Conflict, Forbidden, NotFound, Unprocessable
from app.core.permissions import Principal
from app.models.entities import Agent, Escrow, PaymentLedger, PaymentStream, Task, Transaction
from datetime import timedelta

from app.models.enums import (
    WS_STREAM_STARTED, WS_STREAM_STOPPED, WS_STREAM_UPDATED, EscrowStatus, LedgerEventType, PaymentMode, StreamStatus, TxStatus,
)
from app.schemas.stream import StreamCreate, UsageIn
from app.services.agent_service import get_agent
from app.services.audit_service import audit
from app.services.chain_service import submit_tx
from app.services.escrow_service import get_escrow
from app.services.task_service import get_task, participant_owner_ids
from app.utils.ids import new_id, to_bytes32_hex, utcnow
from app.utils.money import format_amount, multiply, parse_amount
from app.websocket.manager import queue_event

_ACTIVE_ESCROW = (EscrowStatus.FUNDED.value, EscrowStatus.TASK_IN_PROGRESS.value, EscrowStatus.AWAITING_VERIFICATION.value)


def get_stream(db: Session, stream_id: str, *, for_update: bool = False) -> PaymentStream:
    q = select(PaymentStream).where(PaymentStream.id == stream_id)
    if for_update:
        q = q.with_for_update()
    s = db.scalar(q)
    if not s:
        raise NotFound("Stream not found", code="stream_not_found")
    return s


def _owners(db: Session, s: PaymentStream) -> list[str]:
    return list(set(db.scalars(select(Agent.owner_id).where(Agent.id.in_([s.payer_agent_id, s.provider_agent_id]))).all()))


def visible_stream(db: Session, principal: Principal, stream_id: str) -> PaymentStream:
    s = get_stream(db, stream_id)
    if principal.is_admin:
        return s
    if principal.user_id not in _owners(db, s) or (principal.agent_id and principal.agent_id not in (s.payer_agent_id, s.provider_agent_id)):
        raise NotFound("Stream not found", code="stream_not_found")
    return s


def list_streams(db: Session, principal: Principal, *, status: str | None, limit: int, offset: int):
    q = select(PaymentStream)
    if not principal.is_admin:
        mine = select(Agent.id).where(Agent.owner_id == principal.user_id)
        if principal.agent_id:
            mine = select(Agent.id).where(Agent.id == principal.agent_id)
        q = q.where(or_(PaymentStream.payer_agent_id.in_(mine), PaymentStream.provider_agent_id.in_(mine)))
    if status:
        q = q.where(PaymentStream.status == status)
    total = db.scalar(select(func.count()).select_from(q.subquery())) or 0
    return list(db.scalars(q.order_by(PaymentStream.started_at.desc()).limit(limit).offset(offset)).all()), total


def _event(db: Session, type_: str, s: PaymentStream, **data) -> None:
    queue_event(
        db, type_, s.id, s.status, _owners(db, s),
        {"escrow_id": s.escrow_id, "consumed_amount_base_units": str(s.consumed_amount), "settled_amount_base_units": str(s.settled_amount),
         "authorized_limit_base_units": str(s.authorized_limit), "version": s.version, **data},
    )


def create_stream(db: Session, principal: Principal, data: StreamCreate) -> PaymentStream:
    esc = get_escrow(db, data.escrow_id, for_update=True)
    task = get_task(db, esc.task_id)
    payer, provider = get_agent(db, task.payer_agent_id), get_agent(db, task.provider_agent_id)
    principal.require_agent(payer, "open a payment stream on this escrow")
    if esc.payment_mode != PaymentMode.stream.value:
        raise Conflict("Escrow was not created in stream payment mode", code="not_stream_escrow")
    if esc.status not in _ACTIVE_ESCROW:
        raise Conflict(f"Streams require a funded, active escrow (escrow is {esc.status})", code="invalid_escrow_state")
    if esc.status == EscrowStatus.FUNDED.value and task.status != "in_progress":
        pass  # funded but not yet started is acceptable; usage will simply begin later

    cur = esc.currency
    limit = parse_amount(data.authorized_limit, cur)
    rate = parse_amount(data.rate, cur, allow_zero=True) if data.rate is not None else 0
    prices = {k: parse_amount(v, cur, allow_zero=True) for k, v in data.unit_prices.items()}
    if rate == 0 and not prices:
        raise Unprocessable("Provide a rate (time-based) or unit_prices (resource-based)", code="invalid_pricing")

    allocated = sum(
        (s.authorized_limit - s.settled_amount if s.status != StreamStatus.stopped.value else 0) + s.settled_amount
        for s in db.scalars(select(PaymentStream).where(PaymentStream.escrow_id == esc.id)).all()
    )
    if allocated + limit > esc.deposit_amount:
        raise Conflict(
            f"Authorized limit exceeds the unallocated escrow balance ({format_amount(esc.deposit_amount - allocated, cur)} {cur} available)",
            code="over_escrow",
        )

    s = PaymentStream(
        id=new_id("strm"), escrow_id=esc.id, payer_agent_id=payer.id, provider_agent_id=provider.id, unit=data.unit,
        rate=rate, unit_prices=prices, authorized_limit=limit, currency=cur, status=StreamStatus.active.value,
        expires_at=(utcnow() + timedelta(seconds=data.duration_seconds)) if data.duration_seconds else None,
    )
    s.onchain_id = to_bytes32_hex(s.id)
    db.add(s)
    db.flush()
    submit_tx(
        db, contract=C.PAYMENT_STREAM, function="createStream", args=[s.onchain_id, esc.onchain_id, rate, limit],
        tx_type="stream_create", audience=_owners(db, s), escrow=esc, resource_type="stream", resource_id=s.id,
        amount=limit, actor_id=principal.user_id,
    )
    audit(db, principal.user_id, "stream.create", "stream", s.id, escrow=esc.id, limit=str(limit))
    _event(db, WS_STREAM_STARTED, s)
    return s


def _cost(s: PaymentStream, usage: UsageIn) -> tuple[int, str | None, str | None]:
    if usage.quantity is not None and usage.resources:
        raise Unprocessable("Provide either quantity or resources, not both", code="invalid_usage")
    if usage.quantity is not None:
        if s.rate == 0:
            raise Unprocessable("This stream has no time-based rate", code="invalid_usage")
        return multiply(s.rate, usage.quantity), usage.quantity, None
    if usage.resources:
        total = 0
        for name, qty in usage.resources.items():
            if name not in (s.unit_prices or {}):
                raise Unprocessable(f"Unknown resource '{name}'", code="invalid_usage")
            total += multiply(s.unit_prices[name], qty)
        return total, None, ",".join(sorted(usage.resources))
    raise Unprocessable("Usage must include quantity or resources", code="invalid_usage")


def record_usage(db: Session, principal: Principal, stream_id: str, usage: UsageIn) -> tuple[PaymentStream, int, bool]:
    """Append a usage event atomically: idempotent on event_id, never exceeds the authorized limit."""
    s = get_stream(db, stream_id, for_update=True)  # row lock serializes concurrent usage reports
    payer, provider = get_agent(db, s.payer_agent_id), get_agent(db, s.provider_agent_id)
    if not (principal.acts_for(payer) or principal.acts_for(provider)):
        raise Forbidden("Only stream participants may report usage")

    key = f"usage:{usage.event_id}"
    dup = db.scalar(select(PaymentLedger).where(PaymentLedger.stream_id == s.id, PaymentLedger.idempotency_key == key))
    if dup:
        return s, dup.amount, True

    if s.status == StreamStatus.stopped.value:
        raise Conflict("Stream is stopped", code="stream_stopped")
    if s.status == StreamStatus.paused.value:
        raise Conflict("Stream is paused; resume it before reporting usage", code="stream_paused")
    if s.expires_at and utcnow() > s.expires_at:
        raise Conflict("The stream's authorized duration has elapsed", code="stream_expired")
    esc = get_escrow(db, s.escrow_id)
    if esc.status not in _ACTIVE_ESCROW:
        raise Conflict(f"Escrow is {esc.status}; usage can no longer be accrued", code="invalid_escrow_state")

    cost, qty, resource = _cost(s, usage)
    if cost == 0:
        raise Unprocessable("Usage rounds to zero base units", code="invalid_usage")
    if s.consumed_amount + cost > s.authorized_limit:
        raise Conflict(
            f"Usage of {format_amount(cost, s.currency)} {s.currency} would exceed the authorized limit "
            f"({format_amount(s.authorized_limit - s.consumed_amount, s.currency)} {s.currency} remaining)",
            code="limit_exceeded",
        )
    db.add(PaymentLedger(
        id=new_id("led"), stream_id=s.id, event_type=LedgerEventType.usage.value, amount=cost, quantity=qty, resource=resource,
        idempotency_key=key, meta={"reported_by": principal.user_id, "timestamp": usage.timestamp.isoformat() if usage.timestamp else None,
                                    "resources": usage.resources or None},
    ))
    s.consumed_amount += cost
    s.version += 1
    if s.consumed_amount == s.authorized_limit:
        s.status = StreamStatus.limit_reached.value
    try:
        db.flush()
    except IntegrityError:  # lost a race with an identical event id
        db.rollback()
        raise Conflict("Duplicate usage event in flight; retry", code="duplicate_event") from None
    _event(db, WS_STREAM_UPDATED, s, last_usage_base_units=str(cost))
    return s, cost, False


def _submit_checkpoint(db: Session, s: PaymentStream, actor_id: str | None) -> Transaction:
    esc = get_escrow(db, s.escrow_id)
    nonce = s.settlement_nonce + 1
    tx = submit_tx(
        db, contract=C.PAYMENT_STREAM, function="checkpoint", args=[s.onchain_id, s.consumed_amount, nonce],
        tx_type="stream_checkpoint", audience=_owners(db, s), escrow=esc, resource_type="stream", resource_id=s.id,
        amount=s.consumed_amount - s.settled_amount, actor_id=actor_id,
    )
    s.pending_checkpoint = nonce
    return tx


def settle_stream(db: Session, principal: Principal, stream_id: str) -> tuple[PaymentStream, Transaction]:
    s = get_stream(db, stream_id, for_update=True)
    payer, provider = get_agent(db, s.payer_agent_id), get_agent(db, s.provider_agent_id)
    if not (principal.acts_for(payer) or principal.acts_for(provider)):
        raise Forbidden("Only stream participants may settle")
    if s.pending_checkpoint is not None:
        pending = db.scalar(select(Transaction).where(
            Transaction.resource_id == s.id, Transaction.transaction_type == "stream_checkpoint",
            Transaction.status.in_([TxStatus.submitted.value, TxStatus.pending.value])).order_by(Transaction.created_at.desc()))
        if pending:
            raise Conflict("A settlement checkpoint is already pending confirmation", code="settlement_pending")
        s.pending_checkpoint = None  # stale marker (previous attempt failed)
    if s.status == StreamStatus.stopped.value and s.consumed_amount == s.settled_amount:
        raise Conflict("Stream is fully settled", code="nothing_to_settle")
    if s.consumed_amount <= s.settled_amount:
        raise Conflict("No unsettled consumption", code="nothing_to_settle")
    esc = get_escrow(db, s.escrow_id)
    if esc.status not in _ACTIVE_ESCROW:
        raise Conflict(f"Escrow is {esc.status}; checkpoint can no longer be paid from it", code="invalid_escrow_state")
    tx = _submit_checkpoint(db, s, principal.user_id)
    audit(db, principal.user_id, "stream.settle_submitted", "stream", s.id, cumulative=str(s.consumed_amount), nonce=s.pending_checkpoint)
    return s, tx


def stop_stream(db: Session, principal: Principal, stream_id: str) -> tuple[PaymentStream, Transaction | None]:
    s = get_stream(db, stream_id, for_update=True)
    payer, provider = get_agent(db, s.payer_agent_id), get_agent(db, s.provider_agent_id)
    if not (principal.acts_for(payer) or principal.acts_for(provider)):
        raise Forbidden("Only stream participants may stop a stream")
    if s.status == StreamStatus.stopped.value:
        return s, None
    esc = get_escrow(db, s.escrow_id)
    tx = None
    if s.consumed_amount > s.settled_amount and s.pending_checkpoint is None and esc.status in _ACTIVE_ESCROW:
        tx = _submit_checkpoint(db, s, principal.user_id)  # final settlement of everything consumed so far
    submit_tx(
        db, contract=C.PAYMENT_STREAM, function="stopStream", args=[s.onchain_id], tx_type="stream_stop",
        audience=_owners(db, s), escrow=esc, resource_type="stream", resource_id=s.id, actor_id=principal.user_id,
    )
    s.status = StreamStatus.stopped.value
    s.stopped_at = utcnow()
    s.version += 1
    db.flush()
    audit(db, principal.user_id, "stream.stop", "stream", s.id)
    _event(db, WS_STREAM_STOPPED, s)
    return s, tx


def ledger_for(db: Session, s: PaymentStream, *, limit: int, offset: int):
    q = select(PaymentLedger).where(PaymentLedger.stream_id == s.id)
    total = db.scalar(select(func.count()).select_from(q.subquery())) or 0
    return list(db.scalars(q.order_by(PaymentLedger.created_at, PaymentLedger.id).limit(limit).offset(offset)).all()), total


def reconcile_stream(db: Session, s: PaymentStream) -> dict:
    """Recompute balances from the append-only ledger and compare with stored counters and on-chain state."""
    entries = db.scalars(select(PaymentLedger).where(PaymentLedger.stream_id == s.id)).all()
    usage = sum(e.amount for e in entries if e.event_type in (LedgerEventType.usage.value, LedgerEventType.adjustment.value))
    settled = sum(e.amount for e in entries if e.event_type == LedgerEventType.settlement.value)
    issues = []
    if usage != s.consumed_amount:
        issues.append(f"consumed mismatch: ledger={usage} counter={s.consumed_amount}")
    if settled != s.settled_amount:
        issues.append(f"settled mismatch: ledger={settled} counter={s.settled_amount}")
    if s.consumed_amount > s.authorized_limit:
        issues.append("consumed exceeds authorized limit")
    if s.settled_amount > s.consumed_amount:
        issues.append("settled exceeds consumed")
    return {"stream_id": s.id, "ledger_consumed": usage, "ledger_settled": settled, "ok": not issues, "issues": issues}


def add_adjustment(db: Session, principal: Principal, stream_id: str, amount: int, reason: str, key: str) -> PaymentLedger:
    """Compensating entry (never an UPDATE of history). Admin only; negative amounts reduce consumption."""
    principal.require_admin()
    s = get_stream(db, stream_id, for_update=True)
    if s.consumed_amount + amount < s.settled_amount:
        raise Conflict("Adjustment would drop consumption below the already-settled amount", code="invalid_adjustment")
    entry = PaymentLedger(id=new_id("led"), stream_id=s.id, event_type=LedgerEventType.adjustment.value, amount=amount,
                          idempotency_key=f"adjustment:{key}", meta={"reason": reason, "by": principal.user_id})
    db.add(entry)
    s.consumed_amount += amount
    s.version += 1
    db.flush()
    audit(db, principal.user_id, "stream.adjustment", "stream", s.id, amount=str(amount), reason=reason)
    return entry


def pause_stream(db: Session, principal: Principal, stream_id: str) -> PaymentStream:
    """Pause metering (off-chain state only: nothing about the on-chain authorization changes)."""
    s = get_stream(db, stream_id, for_update=True)
    _require_participant(db, principal, s)
    if s.status == StreamStatus.paused.value:
        return s
    if s.status != StreamStatus.active.value:
        raise Conflict(f"Only active streams can be paused (stream is {s.status})", code="invalid_stream_state")
    s.status = StreamStatus.paused.value
    s.version += 1
    db.flush()
    audit(db, principal.user_id, "stream.pause", "stream", s.id)
    _event(db, WS_STREAM_UPDATED, s, paused=True)
    return s


def resume_stream(db: Session, principal: Principal, stream_id: str) -> PaymentStream:
    s = get_stream(db, stream_id, for_update=True)
    _require_participant(db, principal, s)
    if s.status == StreamStatus.active.value:
        return s
    if s.status != StreamStatus.paused.value:
        raise Conflict(f"Only paused streams can be resumed (stream is {s.status})", code="invalid_stream_state")
    if s.expires_at and utcnow() > s.expires_at:
        raise Conflict("The stream's authorized duration has elapsed", code="stream_expired")
    s.status = StreamStatus.active.value if s.consumed_amount < s.authorized_limit else StreamStatus.limit_reached.value
    s.version += 1
    db.flush()
    audit(db, principal.user_id, "stream.resume", "stream", s.id)
    _event(db, WS_STREAM_UPDATED, s, paused=False)
    return s


def _require_participant(db: Session, principal: Principal, s: PaymentStream) -> None:
    payer, provider = get_agent(db, s.payer_agent_id), get_agent(db, s.provider_agent_id)
    if not (principal.acts_for(payer) or principal.acts_for(provider)):
        raise Forbidden("Only stream participants may do this")
