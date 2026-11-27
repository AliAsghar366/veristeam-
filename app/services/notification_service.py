"""Persisted in-app notifications, written in the same transaction as the state change that caused them."""
from __future__ import annotations

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.core.errors import NotFound
from app.models.entities import Notification, User
from app.utils.ids import new_id, utcnow

# Chatty events stay realtime-only.
EPHEMERAL = {"stream.updated", "transaction.confirmed"}

TITLES = {
    "agent.status_changed": "Agent status changed", "stream.started": "Payment stream started", "stream.stopped": "Payment stream stopped",
    "escrow.created": "Escrow created", "escrow.released": "Escrow released", "escrow.refunded": "Escrow refunded",
    "verification.completed": "Verification completed", "transaction.failed": "Transaction failed",
}


def persist_for_event(db: Session, ev) -> None:
    if ev.type in EPHEMERAL or not ev.audience:
        return
    users = db.scalars(select(User).where(User.id.in_(ev.audience))).all()
    for u in users:
        if ev.type in (u.notification_prefs or {}).get("muted", []):
            continue
        db.add(Notification(id=new_id("ntf"), user_id=u.id, type=ev.type, resource_id=ev.resource_id, status=ev.status, data=ev.data))


def list_for(db: Session, user_id: str, *, unread_only: bool, limit: int) -> tuple[list[Notification], int]:
    q = select(Notification).where(Notification.user_id == user_id)
    unread = db.scalar(select(func.count()).select_from(Notification).where(Notification.user_id == user_id, Notification.read_at.is_(None))) or 0
    if unread_only:
        q = q.where(Notification.read_at.is_(None))
    return list(db.scalars(q.order_by(Notification.created_at.desc()).limit(limit))), unread


def mark_read(db: Session, user_id: str, ids: list[str] | None) -> int:
    q = update(Notification).where(Notification.user_id == user_id, Notification.read_at.is_(None))
    if ids:
        q = q.where(Notification.id.in_(ids))
    return db.execute(q.values(read_at=utcnow())).rowcount or 0


def title_of(type_: str) -> str:
    return TITLES.get(type_, type_)
