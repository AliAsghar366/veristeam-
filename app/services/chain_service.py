"""Submitting transactions and keeping the DB honest about their lifecycle.

submitted -> pending (hash known) -> confirmed | failed.  A submitted transaction is never treated
as confirmed; money-moving escrow states only change when the event listener sees the confirmed log.
"""
from __future__ import annotations

import logging

from sqlalchemy.orm import Session

from app.blockchain import contracts as C
from app.blockchain.client import ChainRevert, get_chain_client
from app.core.config import get_settings
from app.core.errors import Conflict
from app.models.entities import Escrow, Transaction
from app.models.enums import WS_TRANSACTION_FAILED, TxStatus
from app.services.audit_service import audit
from app.utils.ids import new_id
from app.websocket.manager import Event, hub


log = logging.getLogger(__name__)


def submit_tx(
    db: Session,
    *,
    contract: str,
    function: str,
    args: list,
    tx_type: str,
    audience: list[str],
    escrow: Escrow | None = None,
    resource_type: str | None = None,
    resource_id: str | None = None,
    amount: int | None = None,
    value: int = 0,
    sender: str | None = None,
    role: str = "operator",
    actor_id: str | None = None,
) -> Transaction:
    """Send a contract call. Reverts surface as 409 `chain_reverted`; outages as 503 (nothing is recorded as done)."""
    client = get_chain_client()
    tx = Transaction(
        id=new_id("tx"),
        escrow_id=escrow.id if escrow else None,
        resource_type=resource_type or ("escrow" if escrow else None),
        resource_id=resource_id or (escrow.id if escrow else None),
        chain_id=client.chain_id,
        transaction_type=tx_type,
        amount=amount,
        status=TxStatus.submitted.value,
        audience=sorted(set(audience)),
    )
    try:
        tx.transaction_hash = client.send(contract, function, args, value=value, sender=sender, role=role)
    except ChainRevert as exc:
        _record_failure(tx, str(exc))
        raise Conflict(f"Blockchain rejected the operation: {exc}", code="chain_reverted") from exc
    tx.status = TxStatus.pending.value
    db.add(tx)
    db.flush()
    audit(db, actor_id, f"tx.{tx_type}", "transaction", tx.id, hash=tx.transaction_hash, contract=contract, function=function)
    return tx


def _record_failure(tx: Transaction, reason: str) -> None:
    """A call rejected before reaching the chain (revert at simulation) never becomes a transaction row:
    the caller's DB transaction rolls back. It is logged for monitoring and surfaced to the audience."""
    tx.status = TxStatus.failed.value
    tx.error = reason[:2000]
    log.warning("chain call rejected type=%s resource=%s/%s reason=%s", tx.transaction_type, tx.resource_type, tx.resource_id, reason)
    hub.publish(
        Event(
            type=WS_TRANSACTION_FAILED,
            resource_id=tx.id,
            status=TxStatus.failed.value,
            audience=list(tx.audience or []),
            data={"transaction_type": tx.transaction_type, "resource_type": tx.resource_type, "resource_id": tx.resource_id, "error": reason[:300]},
        )
    )


def onchain_escrow_address() -> str:
    return get_chain_client().contract_address(C.ESCROW_MANAGER)


def maybe_sync(db: Session) -> None:
    """In dev/mock (and optionally anywhere) apply chain events inline so API responses reflect confirmed state."""
    if get_settings().chain_auto_sync:
        from app.blockchain.event_listener import ChainSync

        ChainSync(db).run_until_idle()
