"""Outbound webhooks: signed (HMAC-SHA256) event deliveries with retries and a delivery log.

The signing secret is derived (HMAC of the webhook id under the server secret), shown once at creation and never stored,
so a database leak does not reveal it. Receivers verify `X-VeriStream-Signature: sha256=<hex>` over the raw body.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import logging
import time
from concurrent.futures import ThreadPoolExecutor

import requests
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import Conflict, NotFound
from app.db import SessionLocal
from app.models.entities import Webhook, WebhookDelivery
from app.services.agent_service import validate_endpoint
from app.services.audit_service import audit
from app.utils.ids import new_id

log = logging.getLogger(__name__)
_pool = ThreadPoolExecutor(max_workers=4, thread_name_prefix="webhook")
MAX_HOOKS_PER_USER = 10
RETRY_DELAYS = (0.0, 0.5, 2.0)


def secret_for(webhook_id: str) -> str:
    return hmac.new(get_settings().jwt_secret.encode(), f"webhook:{webhook_id}".encode(), hashlib.sha256).hexdigest()


def sign(secret: str, body: bytes) -> str:
    return "sha256=" + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()


def create(db: Session, user_id: str, url: str, events: list[str]) -> tuple[Webhook, str]:
    validate_endpoint(url)
    if db.scalar(select(Webhook.id).where(Webhook.user_id == user_id, Webhook.url == url)):
        raise Conflict("A webhook for this URL already exists", code="webhook_exists")
    if len(db.scalars(select(Webhook.id).where(Webhook.user_id == user_id)).all()) >= MAX_HOOKS_PER_USER:
        raise Conflict(f"At most {MAX_HOOKS_PER_USER} webhooks per account", code="webhook_limit")
    hook = Webhook(id=new_id("whk"), user_id=user_id, url=url, events=events or ["*"])
    db.add(hook)
    db.flush()
    audit(db, user_id, "webhook.create", "webhook", hook.id, url=url)
    return hook, secret_for(hook.id)


def get_owned(db: Session, user_id: str, webhook_id: str) -> Webhook:
    hook = db.get(Webhook, webhook_id)
    if not hook or hook.user_id != user_id:
        raise NotFound("Webhook not found", code="webhook_not_found")
    return hook


def delete(db: Session, user_id: str, webhook_id: str) -> None:
    hook = get_owned(db, user_id, webhook_id)
    for d in db.scalars(select(WebhookDelivery).where(WebhookDelivery.webhook_id == hook.id)):
        db.delete(d)
    db.flush()  # children first (no ORM relationship to order the deletes)
    db.delete(hook)
    audit(db, user_id, "webhook.delete", "webhook", webhook_id)


def deliveries(db: Session, hook: Webhook, limit: int = 50) -> list[WebhookDelivery]:
    return list(db.scalars(select(WebhookDelivery).where(WebhookDelivery.webhook_id == hook.id).order_by(WebhookDelivery.created_at.desc()).limit(limit)))


def _deliver(hook_id: str, url: str, envelope: dict, event_id: str, event_type: str) -> None:
    body = json.dumps(envelope, separators=(",", ":"), sort_keys=True).encode()
    headers = {
        "Content-Type": "application/json", "User-Agent": "VeriStream-Webhooks/1.0", "X-VeriStream-Event": event_type,
        "X-VeriStream-Delivery": event_id, "X-VeriStream-Signature": sign(secret_for(hook_id), body),
    }
    attempts, status, err, ok = 0, None, None, False
    for delay in RETRY_DELAYS:
        if delay:
            time.sleep(delay)
        attempts += 1
        try:
            r = requests.post(url, data=body, headers=headers, timeout=5, allow_redirects=False)  # never follow redirects (SSRF)
            status = r.status_code
            if 200 <= r.status_code < 300:
                ok, err = True, None
                break
            err = f"HTTP {r.status_code}"
        except requests.RequestException as exc:
            err = str(exc)[:300]
    with SessionLocal() as db:
        db.add(WebhookDelivery(id=new_id("dlv"), webhook_id=hook_id, event_id=event_id, event_type=event_type, status_code=status, attempts=attempts, success=ok, error=err))
        db.commit()


def dispatch(ev) -> None:
    """Called after an event's transaction committed: fan out to the audience's subscribed webhooks."""
    if not ev.audience:
        return
    with SessionLocal() as db:
        hooks = db.scalars(select(Webhook).where(Webhook.user_id.in_(ev.audience), Webhook.active.is_(True))).all()
        targets = [(h.id, h.url) for h in hooks if "*" in (h.events or []) or ev.type in (h.events or [])]
    for hook_id, url in targets:
        _pool.submit(_deliver, hook_id, url, ev.envelope(), ev.event_id, ev.type)


def send_test(db: Session, hook: Webhook) -> None:
    from app.websocket.manager import Event

    ev = Event(type="webhook.test", resource_id=hook.id, status=None, audience=[hook.user_id], data={"message": "Test delivery"})
    _pool.submit(_deliver, hook.id, hook.url, ev.envelope(), ev.event_id, ev.type)
