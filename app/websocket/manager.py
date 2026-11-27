"""Real-time event hub. Events are scoped to an audience of user ids; admins see everything."""
from __future__ import annotations

import asyncio
import itertools
import threading
from collections import deque
from dataclasses import dataclass, field
from typing import Any

from fastapi import WebSocket
from sqlalchemy.orm import Session

from app.utils.ids import new_id, utcnow


@dataclass
class Event:
    type: str
    resource_id: str
    status: str | None
    audience: list[str]
    data: dict[str, Any] = field(default_factory=dict)
    event_id: str = field(default_factory=lambda: new_id("evt"))
    timestamp: str = field(default_factory=lambda: utcnow().strftime("%Y-%m-%dT%H:%M:%S.%fZ"))
    sequence: int = 0

    def envelope(self) -> dict:
        return {
            "event_id": self.event_id,
            "type": self.type,
            "resource_id": self.resource_id,
            "timestamp": self.timestamp,
            "status": self.status,
            "sequence": self.sequence,
            "data": self.data,
        }


@dataclass
class _Subscriber:
    user_id: str
    is_admin: bool
    agent_id: str | None = None


class Hub:
    def __init__(self) -> None:
        self._subs: dict[WebSocket, _Subscriber] = {}
        self._seq = itertools.count(1)
        self._lock = threading.Lock()
        self.loop: asyncio.AbstractEventLoop | None = None
        self.recent: deque[Event] = deque(maxlen=1000)  # also used by tests / debugging

    async def connect(self, ws: WebSocket, user_id: str, is_admin: bool, agent_id: str | None = None) -> None:
        await ws.accept()
        self._subs[ws] = _Subscriber(user_id, is_admin, agent_id)

    def disconnect(self, ws: WebSocket) -> None:
        self._subs.pop(ws, None)

    def publish(self, ev: Event) -> None:
        with self._lock:
            ev.sequence = next(self._seq)
            self.recent.append(ev)
        try:
            from app.services.webhook_service import dispatch

            dispatch(ev)
        except Exception:  # webhook problems must never affect the realtime path
            pass
        loop = self.loop
        if loop and loop.is_running() and self._subs:
            asyncio.run_coroutine_threadsafe(self._broadcast(ev), loop)

    async def _broadcast(self, ev: Event) -> None:
        payload = ev.envelope()
        for ws, sub in list(self._subs.items()):
            if sub.is_admin or sub.user_id in ev.audience:
                try:
                    await ws.send_json(payload)
                except Exception:
                    self.disconnect(ws)


hub = Hub()


def queue_event(
    db: Session,
    type_: str,
    resource_id: str,
    status: str | None,
    audience: list[str],
    data: dict[str, Any] | None = None,
) -> None:
    """Queue an event to be broadcast only if/when the current DB transaction commits."""
    ev = Event(type=type_, resource_id=resource_id, status=status, audience=sorted(set(audience)), data=data or {})
    db.info.setdefault("pending_events", []).append(ev)
    from app.services.notification_service import persist_for_event

    persist_for_event(db, ev)
