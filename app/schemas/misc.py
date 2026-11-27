from __future__ import annotations

from typing import Any

from pydantic import Field

from app.schemas.common import Schema


class NotificationOut(Schema):
    id: str
    type: str
    title: str
    resource_id: str
    status: str | None
    data: dict[str, Any]
    read: bool
    created_at: str


class NotificationList(Schema):
    items: list[NotificationOut]
    unread: int


class MarkRead(Schema):
    ids: list[str] | None = None


class AuditOut(Schema):
    id: str
    actor_id: str | None
    action: str
    resource_type: str
    resource_id: str | None
    meta: dict[str, Any]
    created_at: str


class PasswordChange(Schema):
    current_password: str = Field(max_length=128)
    new_password: str = Field(min_length=10, max_length=128)


class ProfileUpdate(Schema):
    muted_notifications: list[str] | None = Field(default=None, max_length=30)


class WebhookCreate(Schema):
    url: str = Field(max_length=500)
    events: list[str] = Field(default_factory=lambda: ["*"], max_length=20)


class WebhookOut(Schema):
    id: str
    url: str
    events: list[str]
    active: bool
    created_at: str
    secret: str | None = Field(default=None, description="Shown once, at creation")


class DeliveryOut(Schema):
    id: str
    event_id: str
    event_type: str
    status_code: int | None
    attempts: int
    success: bool
    error: str | None
    created_at: str
