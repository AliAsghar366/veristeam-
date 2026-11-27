from __future__ import annotations

from sqlalchemy.orm import Session

from app.models.entities import AuditLog
from app.utils.ids import new_id


def audit(db: Session, actor_id: str | None, action: str, resource_type: str, resource_id: str | None, **meta) -> None:
    db.add(
        AuditLog(id=new_id("aud"), actor_id=actor_id, action=action, resource_type=resource_type, resource_id=resource_id, meta=meta)
    )
