from __future__ import annotations

from collections import Counter

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.permissions import Principal
from app.models.entities import Agent, Escrow, PaymentStream, Task, Verification
from app.models.enums import AgentStatus, StreamStatus, VerificationStatus
from app.utils.ids import utcnow
from app.utils.money import format_amount


def overview(db: Session, principal: Principal) -> dict:
    """Dashboard numbers, scoped to the caller's agents (admins see the whole platform)."""
    agents_q = select(Agent)
    if not principal.is_admin:
        agents_q = agents_q.where(Agent.owner_id == principal.user_id)
    agents = db.scalars(agents_q).all()
    ids = [a.id for a in agents]

    tasks_q = select(Task)
    if not principal.is_admin:
        tasks_q = tasks_q.where(or_(Task.payer_agent_id.in_(ids), Task.provider_agent_id.in_(ids)))
    tasks = db.scalars(tasks_q).all()
    task_ids = [t.id for t in tasks]

    escrows = db.scalars(select(Escrow).where(Escrow.task_id.in_(task_ids))).all() if task_ids else []
    escrow_ids = [e.id for e in escrows]
    streams = db.scalars(select(PaymentStream).where(PaymentStream.escrow_id.in_(escrow_ids))).all() if escrow_ids else []
    verifs = db.scalars(select(Verification).where(Verification.task_id.in_(task_ids))).all() if task_ids else []

    from app.core.config import get_settings

    cur = get_settings().native_currency
    native = [e for e in escrows if e.currency == cur]  # totals below are in the native currency; see by_currency for tokens
    locked = sum(e.deposit_amount - e.released_amount - e.refunded_amount for e in native if e.status not in ("RELEASED", "REFUNDED", "RESOLUTION", "CREATED", "CANCELLED"))
    released = sum(e.released_amount for e in native)
    refunded = sum(e.refunded_amount for e in native)
    by_currency: dict[str, dict] = {}
    for e in escrows:
        row = by_currency.setdefault(e.currency, {"locked": 0, "released": 0, "refunded": 0})
        if e.status not in ("RELEASED", "REFUNDED", "RESOLUTION", "CREATED", "CANCELLED"):
            row["locked"] += e.deposit_amount - e.released_amount - e.refunded_amount
        row["released"] += e.released_amount
        row["refunded"] += e.refunded_amount
    done = [v for v in verifs if v.status in (VerificationStatus.verified.value, VerificationStatus.rejected.value)]
    ok = [v for v in done if v.status == VerificationStatus.verified.value]
    return {
        "currency": cur,
        "by_currency": {c: {k: format_amount(v, c) for k, v in row.items()} for c, row in by_currency.items()},
        "generated_at": utcnow().strftime("%Y-%m-%dT%H:%M:%SZ"),
        "agents": {"total": len(agents), "active": sum(a.status == AgentStatus.active.value for a in agents)},
        "tasks": {"total": len(tasks), "by_status": dict(Counter(t.status for t in tasks))},
        "escrows": {
            "total": len(escrows), "by_status": dict(Counter(e.status for e in escrows)),
            "locked": format_amount(locked, cur), "released": format_amount(released, cur), "refunded": format_amount(refunded, cur),
        },
        "streams": {
            "total": len(streams), "active": sum(s.status == StreamStatus.active.value for s in streams),
            "consumed": format_amount(sum(s.consumed_amount for s in streams if s.currency == cur), cur),
            "settled": format_amount(sum(s.settled_amount for s in streams if s.currency == cur), cur),
        },
        "verifications": {
            "total": len(verifs), "verified": len(ok), "rejected": len(done) - len(ok),
            "success_rate": round(len(ok) / len(done), 4) if done else None,
        },
    }
