"""Small in-process sliding-window rate limiter (per client + route class)."""
from __future__ import annotations

import threading
import time
from collections import defaultdict, deque

from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from app.core.config import get_settings


class RateLimitMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app
        self._hits: dict[tuple[str, str], deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        s = get_settings()
        if scope["type"] != "http" or not s.rate_limit_enabled:
            return await self.app(scope, receive, send)
        path = scope["path"]
        is_auth = path.startswith(f"{s.api_prefix}/auth/")
        limit = s.rate_limit_auth_per_minute if is_auth else s.rate_limit_per_minute
        client = (scope.get("client") or ("anon", 0))[0]
        key = (client, "auth" if is_auth else "api")
        now = time.monotonic()
        with self._lock:
            q = self._hits[key]
            while q and now - q[0] > 60:
                q.popleft()
            allowed = len(q) < limit
            if allowed:
                q.append(now)
            retry = int(60 - (now - q[0])) + 1 if q else 1
        if not allowed:
            resp = JSONResponse(
                {"error": {"code": "rate_limited", "message": "Too many requests", "details": None}},
                status_code=429, headers={"Retry-After": str(retry)},
            )
            return await resp(scope, receive, send)
        await self.app(scope, receive, send)
