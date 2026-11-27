"""Account-level features: notifications, audit trail, password, preferences, webhooks."""
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.dependencies import get_principal, get_user
from app.core.errors import Forbidden, NotFound, Unauthorized
from app.core.idempotency import IdempotentRoute
from app.core.permissions import Principal
from app.core.security import hash_password, verify_password
from app.db import get_db
from app.models.entities import AuditLog, User
from app.schemas.auth import UserOut
from app.schemas.common import iso
from app.schemas.misc import (
    AuditOut, DeliveryOut, MarkRead, NotificationList, NotificationOut, PasswordChange, ProfileUpdate, WebhookCreate, WebhookOut,
)
from app.services import notification_service, webhook_service
from app.services.audit_service import audit

router = APIRouter(tags=["Account"], route_class=IdempotentRoute)


def _user_out(u: User) -> dict:
    return {"id": u.id, "email": u.email, "role": u.role, "created_at": iso(u.created_at), "muted_notifications": (u.notification_prefs or {}).get("muted", [])}


@router.patch("/auth/me", summary="Update preferences")
def update_profile(body: ProfileUpdate, user: User = Depends(get_user), db: Session = Depends(get_db)):
    if body.muted_notifications is not None:
        user.notification_prefs = {**(user.notification_prefs or {}), "muted": sorted(set(body.muted_notifications))}
    audit(db, user.id, "user.update_preferences", "user", user.id)
    db.commit()
    return _user_out(user)


@router.post("/auth/password", status_code=204, summary="Change password")
def change_password(body: PasswordChange, user: User = Depends(get_user), db: Session = Depends(get_db)):
    if not verify_password(body.current_password, user.password_hash):
        audit(db, user.id, "user.password_change_failed", "user", user.id)
        db.commit()
        raise Unauthorized("Current password is incorrect", code="invalid_credentials")
    user.password_hash = hash_password(body.new_password)
    audit(db, user.id, "user.password_changed", "user", user.id)
    db.commit()


@router.get("/notifications", response_model=NotificationList, summary="In-app notifications")
def notifications(unread: bool = False, limit: int = Query(30, ge=1, le=100), principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    items, unread_n = notification_service.list_for(db, principal.user_id, unread_only=unread, limit=limit)
    return NotificationList(
        items=[NotificationOut(id=n.id, type=n.type, title=notification_service.title_of(n.type), resource_id=n.resource_id, status=n.status, data=n.data or {}, read=n.read_at is not None, created_at=iso(n.created_at)) for n in items],
        unread=unread_n,
    )


@router.post("/notifications/read", summary="Mark notifications read")
def read_notifications(body: MarkRead, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    n = notification_service.mark_read(db, principal.user_id, body.ids)
    db.commit()
    return {"updated": n}


@router.get("/audit-logs", summary="Audit trail")
def audit_logs(
    resource_type: str | None = None, resource_id: str | None = None, limit: int = Query(50, ge=1, le=200),
    principal: Principal = Depends(get_principal), db: Session = Depends(get_db),
):
    """Without a resource: your own account activity (security events). With a resource: its trail, if you are a participant."""
    q = select(AuditLog)
    if resource_type and resource_id:
        _authorize_resource(db, principal, resource_type, resource_id)
        q = q.where(AuditLog.resource_type == resource_type, AuditLog.resource_id == resource_id)
    else:
        q = q.where(AuditLog.actor_id == principal.user_id) if not principal.is_admin else q
    rows = db.scalars(q.order_by(AuditLog.created_at.desc()).limit(limit)).all()
    return {"items": [AuditOut(id=a.id, actor_id=a.actor_id, action=a.action, resource_type=a.resource_type, resource_id=a.resource_id, meta=a.meta or {}, created_at=iso(a.created_at)) for a in rows]}


def _authorize_resource(db: Session, principal: Principal, rtype: str, rid: str) -> None:
    from app.services import escrow_service, payment_service, task_service, verification_service

    if rtype == "task":
        task_service.visible_task(db, principal, rid)
    elif rtype == "escrow":
        escrow_service.visible_escrow(db, principal, rid)
    elif rtype == "stream":
        payment_service.visible_stream(db, principal, rid)
    elif rtype == "verification":
        task_service.visible_task(db, principal, verification_service.get_verification(db, rid).task_id)
    elif rtype == "agent":
        from app.services.agent_service import get_agent

        a = get_agent(db, rid)
        if not (principal.is_admin or a.owner_id == principal.user_id):
            raise NotFound("Agent not found", code="agent_not_found")
    else:
        raise Forbidden("Unsupported resource type", code="unsupported_resource")


# ------------------------------------------------------------------ webhooks
def _hook_out(h, secret: str | None = None) -> WebhookOut:
    return WebhookOut(id=h.id, url=h.url, events=h.events or [], active=h.active, created_at=iso(h.created_at), secret=secret)


@router.get("/webhooks", response_model=list[WebhookOut], summary="List webhooks")
def list_webhooks(user: User = Depends(get_user), db: Session = Depends(get_db)):
    from app.models.entities import Webhook

    return [_hook_out(h) for h in db.scalars(select(Webhook).where(Webhook.user_id == user.id).order_by(Webhook.created_at.desc()))]


@router.post("/webhooks", response_model=WebhookOut, status_code=201, summary="Create webhook (secret shown once)")
def create_webhook(body: WebhookCreate, user: User = Depends(get_user), db: Session = Depends(get_db)):
    hook, secret = webhook_service.create(db, user.id, body.url, body.events)
    db.commit()
    return _hook_out(hook, secret)


@router.delete("/webhooks/{webhook_id}", status_code=204, summary="Delete webhook")
def delete_webhook(webhook_id: str, user: User = Depends(get_user), db: Session = Depends(get_db)):
    webhook_service.delete(db, user.id, webhook_id)
    db.commit()


@router.get("/webhooks/{webhook_id}/deliveries", response_model=list[DeliveryOut], summary="Delivery log")
def webhook_deliveries(webhook_id: str, user: User = Depends(get_user), db: Session = Depends(get_db)):
    hook = webhook_service.get_owned(db, user.id, webhook_id)
    return [DeliveryOut(id=d.id, event_id=d.event_id, event_type=d.event_type, status_code=d.status_code, attempts=d.attempts, success=d.success, error=d.error, created_at=iso(d.created_at)) for d in webhook_service.deliveries(db, hook)]


@router.post("/webhooks/{webhook_id}/test", status_code=202, summary="Send a test delivery")
def test_webhook(webhook_id: str, user: User = Depends(get_user), db: Session = Depends(get_db)):
    webhook_service.send_test(db, webhook_service.get_owned(db, user.id, webhook_id))
    return {"queued": True}
