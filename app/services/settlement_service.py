"""Settlement engine: authorizes and executes payment only after verification, never twice."""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.blockchain import contracts as C
from app.core.config import get_settings
from app.core.errors import Conflict
from app.models.entities import Escrow, Task, Transaction
from app.models.enums import EscrowStatus, TxStatus
from app.services.audit_service import audit
from app.services.chain_service import submit_tx


def _audience(db: Session, task: Task) -> list[str]:
    from app.services.task_service import participant_owner_ids

    return participant_owner_ids(db, task)


def _pending_tx(db: Session, escrow: Escrow, tx_type: str) -> Transaction | None:
    return db.scalar(
        select(Transaction).where(
            Transaction.escrow_id == escrow.id, Transaction.transaction_type == tx_type,
            Transaction.status.in_([TxStatus.submitted.value, TxStatus.pending.value]),
        )
    )


def on_verified(db: Session, task: Task, escrow: Escrow, *, actor_id: str | None) -> None:
    """VERIFIED -> SETTLEMENT_AUTHORIZED, then (optionally) release immediately."""
    if escrow.status != EscrowStatus.VERIFIED.value:
        return
    submit_tx(
        db, contract=C.ESCROW_MANAGER, function="authorizeSettlement", args=[escrow.onchain_id],
        tx_type="escrow_authorize_settlement", audience=_audience(db, task), escrow=escrow, actor_id=actor_id,
    )
    escrow.status = EscrowStatus.SETTLEMENT_AUTHORIZED.value
    db.flush()
    audit(db, actor_id, "settlement.authorized", "escrow", escrow.id)
    if get_settings().auto_settle:
        release(db, task, escrow, actor_id=actor_id)


def release(db: Session, task: Task, escrow: Escrow, *, actor_id: str | None) -> Transaction:
    """Submit the on-chain release. The DB flips to RELEASED only when the confirmed event arrives."""
    if escrow.status != EscrowStatus.SETTLEMENT_AUTHORIZED.value:
        raise Conflict(f"Escrow is {escrow.status}; settlement is not authorized", code="invalid_escrow_state")
    pending = _pending_tx(db, escrow, "escrow_release")
    if pending:
        return pending  # duplicate-settlement guard: a release is already in flight
    tx = submit_tx(
        db, contract=C.ESCROW_MANAGER, function="release", args=[escrow.onchain_id], tx_type="escrow_release",
        audience=_audience(db, task), escrow=escrow, amount=escrow.deposit_amount - escrow.released_amount - escrow.refunded_amount,
        actor_id=actor_id,
    )
    audit(db, actor_id, "settlement.release_submitted", "escrow", escrow.id, tx=tx.id)
    return tx
