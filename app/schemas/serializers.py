"""ORM -> API representations. Monetary values are decimal strings plus exact base units."""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import (
    Agent, Dispute, Escrow, PaymentLedger, PaymentStream, Task, Transaction, Verification,
)
from app.schemas.agent import AgentOwnerView, AgentPublic, AgentRegistered
from app.schemas.common import iso
from app.schemas.escrow import DisputeOut, EscrowOut, TransactionOut
from app.schemas.stream import LedgerEntryOut, StreamOut
from app.schemas.task import TaskOut
from app.schemas.verification import VerificationOut
from app.utils.money import format_amount as fmt


def agent_public(a: Agent) -> AgentPublic:
    return AgentPublic(
        id=a.id, name=a.name, description=a.description, category=a.category, endpoint=a.endpoint,
        wallet_address=a.wallet_address, pricing_model=a.pricing_model or {}, status=a.status, created_at=iso(a.created_at),
    )


def agent_owner(a: Agent, api_key: str | None = None):
    data = dict(
        id=a.id, name=a.name, description=a.description, category=a.category, endpoint=a.endpoint,
        wallet_address=a.wallet_address, pricing_model=a.pricing_model or {}, status=a.status,
        created_at=iso(a.created_at), owner_id=a.owner_id, spending_permissions=a.spending_permissions or {},
        api_key_prefix=a.api_key_prefix, updated_at=iso(a.updated_at),
    )
    return AgentRegistered(**data, api_key=api_key) if api_key is not None else AgentOwnerView(**data)


def task_out(db: Session, t: Task) -> TaskOut:
    esc = db.scalar(select(Escrow.id).where(Escrow.task_id == t.id))
    ver = db.scalar(select(Verification.id).where(Verification.task_id == t.id).order_by(Verification.created_at.desc()))
    return TaskOut(
        id=t.id, request_id=t.request_id, payer_agent_id=t.payer_agent_id, provider_agent_id=t.provider_agent_id,
        service_type=t.service_type, maximum_budget=fmt(t.budget, t.currency), maximum_budget_base_units=str(t.budget),
        currency=t.currency, status=t.status, payment_mode=t.payment_mode, verification_required=t.verification_required,
        deadline=iso(t.deadline), execution_id=t.execution_id, input=t.input or {}, result=t.result, escrow_id=esc,
        verification_id=ver, created_at=iso(t.created_at), accepted_at=iso(t.accepted_at), completed_at=iso(t.completed_at),
    )


def escrow_out(e: Escrow) -> EscrowOut:
    return EscrowOut(
        id=e.id, task_id=e.task_id, contract_address=e.contract_address, chain_id=e.chain_id, onchain_id=e.onchain_id,
        payer_wallet=e.payer_wallet, provider_wallet=e.provider_wallet, currency=e.currency, token_address=e.token_address,
        deposit_amount=fmt(e.deposit_amount, e.currency), deposit_amount_base_units=str(e.deposit_amount),
        released_amount=fmt(e.released_amount, e.currency), refunded_amount=fmt(e.refunded_amount, e.currency),
        payment_mode=e.payment_mode, status=e.status, deadline=iso(e.deadline), created_at=iso(e.created_at),
        updated_at=iso(e.updated_at),
    )


def tx_parties(db: Session, t: Transaction) -> tuple[str | None, str | None]:
    """Human-meaningful sender/receiver of the value movement (contract calls without value show the operator)."""
    e = db.get(Escrow, t.escrow_id) if t.escrow_id else None
    if not e:
        return None, None
    contract = e.contract_address
    match t.transaction_type:
        case "escrow_fund":
            return e.payer_wallet, contract
        case "escrow_release" | "stream_checkpoint":
            return contract, e.provider_wallet
        case "escrow_refund":
            return contract, e.payer_wallet
        case "escrow_resolve_dispute":
            return contract, f"{e.provider_wallet} / {e.payer_wallet}"
        case _:
            return "backend operator", contract


def _tx_token(db, t: Transaction) -> str:
    from app.core.config import get_settings

    e = db.get(Escrow, t.escrow_id) if (db is not None and t.escrow_id) else None
    return e.currency if e else get_settings().native_currency


def tx_out(t: Transaction, db: Session | None = None) -> TransactionOut:
    sender, receiver = tx_parties(db, t) if db is not None else (None, None)
    return TransactionOut(sender=sender, receiver=receiver,
        id=t.id, escrow_id=t.escrow_id, resource_type=t.resource_type, resource_id=t.resource_id,
        transaction_hash=t.transaction_hash, chain_id=t.chain_id, transaction_type=t.transaction_type,
        amount=str(t.amount) if t.amount is not None else None, token=_tx_token(db, t), status=t.status, error=t.error,
        block_number=t.block_number, created_at=iso(t.created_at),
    )


def stream_out(s: PaymentStream) -> StreamOut:
    c = s.currency
    return StreamOut(
        id=s.id, escrow_id=s.escrow_id, payer_agent_id=s.payer_agent_id, provider_agent_id=s.provider_agent_id,
        currency=c, unit=s.unit, rate=fmt(s.rate, c), unit_prices={k: fmt(v, c) for k, v in (s.unit_prices or {}).items()},
        authorized_limit=fmt(s.authorized_limit, c), consumed_amount=fmt(s.consumed_amount, c),
        settled_amount=fmt(s.settled_amount, c), remaining_amount=fmt(s.authorized_limit - s.consumed_amount, c),
        unsettled_amount=fmt(s.consumed_amount - s.settled_amount, c), settlement_nonce=s.settlement_nonce,
        status=s.status, version=s.version, started_at=iso(s.started_at), stopped_at=iso(s.stopped_at), expires_at=iso(s.expires_at),
    )


def ledger_out(l: PaymentLedger, currency: str) -> LedgerEntryOut:
    return LedgerEntryOut(
        id=l.id, stream_id=l.stream_id, event_type=l.event_type, amount=fmt(l.amount, currency), quantity=l.quantity,
        resource=l.resource, idempotency_key=l.idempotency_key, meta=l.meta or {}, created_at=iso(l.created_at),
    )


def verification_out(v: Verification) -> VerificationOut:
    return VerificationOut(
        id=v.id, task_id=v.task_id, execution_id=v.execution_id, method=v.method, status=v.status,
        artifact_hash=v.artifact_hash, evidence_reference=v.evidence_reference, result=v.result or {},
        created_at=iso(v.created_at), verified_at=iso(v.verified_at),
    )


def dispute_out(d: Dispute) -> DisputeOut:
    return DisputeOut(
        id=d.id, task_id=d.task_id, escrow_id=d.escrow_id, opened_by=d.opened_by, reason=d.reason, status=d.status,
        resolution=d.resolution, created_at=iso(d.created_at), resolved_at=iso(d.resolved_at),
    )
