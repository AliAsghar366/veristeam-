from __future__ import annotations

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.blockchain import contracts as C
from app.blockchain.client import ChainRevert, get_chain_client
from app.core.errors import AppError, Conflict, Forbidden, NotFound
from app.core.permissions import Principal
from app.models.entities import Agent, Dispute, Escrow, Task, Verification
from app.models.enums import DisputeStatus, EscrowStatus, TaskStatus, VerificationStatus
from app.services.agent_service import get_agent
from app.services.audit_service import audit
from app.services.chain_service import submit_tx
from app.services.escrow_service import get_escrow
from app.services.task_service import get_task, participant_owner_ids
from app.utils.ids import new_id, to_bytes32_hex, utcnow
from app.utils.money import parse_amount

_DISPUTABLE = (EscrowStatus.TASK_IN_PROGRESS.value, EscrowStatus.AWAITING_VERIFICATION.value, EscrowStatus.REJECTED.value)


def open_dispute(db: Session, principal: Principal, escrow_id: str, reason: str) -> Dispute:
    esc = get_escrow(db, escrow_id, for_update=True)
    task = get_task(db, esc.task_id, for_update=True)
    payer, provider = get_agent(db, task.payer_agent_id), get_agent(db, task.provider_agent_id)
    if not (principal.acts_for(payer) or principal.acts_for(provider)):
        raise Forbidden("Only escrow participants may open a dispute")
    if esc.status not in _DISPUTABLE:
        raise Conflict(f"A dispute cannot be opened while the escrow is {esc.status}", code="invalid_escrow_state")

    import hashlib

    reason_hash = "0x" + hashlib.sha256(reason.encode()).hexdigest()
    submit_tx(
        db, contract=C.ESCROW_MANAGER, function="openDispute", args=[esc.onchain_id, reason_hash], tx_type="escrow_open_dispute",
        audience=participant_owner_ids(db, task), escrow=esc, actor_id=principal.user_id,
    )
    esc.status = EscrowStatus.DISPUTED.value
    task.status = TaskStatus.disputed.value
    dispute = Dispute(id=new_id("dsp"), task_id=task.id, escrow_id=esc.id, opened_by=principal.user_id, reason=reason)
    db.add(dispute)

    ver = db.scalar(select(Verification).where(Verification.task_id == task.id).order_by(Verification.created_at.desc()))
    if ver and ver.status in (VerificationStatus.verified.value, VerificationStatus.rejected.value):
        try:
            submit_tx(
                db, contract=C.VERIFICATION_REGISTRY, function="markDisputed", args=[to_bytes32_hex(ver.id)],
                tx_type="verification_dispute", audience=participant_owner_ids(db, task), escrow=esc,
                resource_type="verification", resource_id=ver.id, actor_id=principal.user_id,
            )
        except AppError:
            pass
        ver.status = VerificationStatus.disputed.value
    db.flush()
    audit(db, principal.user_id, "dispute.open", "dispute", dispute.id, escrow=esc.id)
    return dispute


def resolve_dispute(db: Session, principal: Principal, escrow_id: str, provider_amount: str, note: str | None) -> Dispute:
    principal.require_admin()
    esc = get_escrow(db, escrow_id, for_update=True)
    task = get_task(db, esc.task_id, for_update=True)
    dispute = db.scalar(select(Dispute).where(Dispute.escrow_id == esc.id, Dispute.status == DisputeStatus.open.value))
    if not dispute or esc.status != EscrowStatus.DISPUTED.value:
        raise Conflict("No open dispute for this escrow", code="no_open_dispute")
    amount = parse_amount(provider_amount, esc.currency, allow_zero=True)
    remaining = esc.deposit_amount - esc.released_amount - esc.refunded_amount
    if amount > remaining:
        raise Conflict("Provider amount exceeds the unreleased escrow balance", code="over_escrow")

    submit_tx(
        db, contract=C.ESCROW_MANAGER, function="resolveDispute", args=[esc.onchain_id, amount], tx_type="escrow_resolve_dispute",
        audience=participant_owner_ids(db, task), escrow=esc, amount=remaining, role="arbiter", actor_id=principal.user_id,
    )
    dispute.status = DisputeStatus.resolved.value
    dispute.resolved_at = utcnow()
    dispute.resolution = {"provider_amount_base_units": str(amount), "payer_amount_base_units": str(remaining - amount), "note": note, "resolved_by": principal.user_id}
    db.flush()
    audit(db, principal.user_id, "dispute.resolve", "dispute", dispute.id, provider_amount=str(amount))
    return dispute


def list_disputes(db: Session, principal: Principal, *, limit: int, offset: int):
    q = select(Dispute).join(Task, Task.id == Dispute.task_id)
    if not principal.is_admin:
        mine = select(Agent.id).where(Agent.owner_id == principal.user_id)
        q = q.where(or_(Task.payer_agent_id.in_(mine), Task.provider_agent_id.in_(mine)))
    total = db.scalar(select(func.count()).select_from(q.subquery())) or 0
    return list(db.scalars(q.order_by(Dispute.created_at.desc()).limit(limit).offset(offset)).all()), total
