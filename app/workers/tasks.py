"""Background jobs. Plain functions so they run from cron, a Celery task or a worker loop alike."""
from __future__ import annotations

import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.blockchain.client import get_chain_client
from app.models.entities import Escrow, PaymentStream
from app.models.enums import ESCROW_STATUS_BY_CHAIN_INDEX, EscrowStatus
from app.services.audit_service import audit
from app.services.payment_service import reconcile_stream

log = logging.getLogger(__name__)

# Statuses mirrored from the backend without waiting on the chain event; transient differences are expected for these.
_FINAL = {EscrowStatus.RELEASED.value, EscrowStatus.REFUNDED.value, EscrowStatus.RESOLUTION.value}


def reconcile_escrows(db: Session) -> dict:
    """Compare every escrow row with the on-chain state (spec: 'database records reconcile with blockchain state')."""
    client = get_chain_client()
    mismatches = []
    escrows = db.scalars(select(Escrow)).all()
    for e in escrows:
        state = client.get_escrow_state(e.onchain_id)
        issues = []
        if state is None:
            issues.append("escrow missing on chain")
        else:
            chain_status = ESCROW_STATUS_BY_CHAIN_INDEX[state["status"]].value
            if chain_status != e.status:
                issues.append(f"status db={e.status} chain={chain_status}")
            if state["released"] != e.released_amount:
                issues.append(f"released db={e.released_amount} chain={state['released']}")
            if state["refunded"] != e.refunded_amount:
                issues.append(f"refunded db={e.refunded_amount} chain={state['refunded']}")
            if state["amount"] != e.deposit_amount:
                issues.append(f"deposit db={e.deposit_amount} chain={state['amount']}")
        if issues:
            mismatches.append({"escrow_id": e.id, "issues": issues})
            audit(db, None, "reconciliation.mismatch", "escrow", e.id, issues=issues)
            log.error("reconciliation mismatch escrow=%s issues=%s", e.id, issues)
    db.commit()
    return {"checked": len(escrows), "mismatches": mismatches}


def reconcile_streams(db: Session) -> dict:
    reports = [reconcile_stream(db, s) for s in db.scalars(select(PaymentStream)).all()]
    bad = [r for r in reports if not r["ok"]]
    for r in bad:
        audit(db, None, "reconciliation.mismatch", "stream", r["stream_id"], issues=r["issues"])
    db.commit()
    return {"checked": len(reports), "mismatches": bad}


def expire_overdue_tasks(db: Session) -> int:
    """Mark never-accepted tasks past their deadline as expired."""
    from app.models.entities import Task
    from app.models.enums import TaskStatus
    from app.utils.ids import utcnow

    rows = db.scalars(select(Task).where(Task.status == TaskStatus.requested.value, Task.deadline < utcnow())).all()
    for t in rows:
        t.status = TaskStatus.expired.value
    db.commit()
    return len(rows)
