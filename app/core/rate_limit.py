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

    _redis = None
    _redis_url: str | None = None

    def _redis_hit(self, url: str, client: str, cls: str, limit: int) -> tuple[bool, int]:
        """Shared fixed-window counter so limits hold across API replicas. Fails open if Redis is unreachable."""
        try:
            import redis

            if self._redis is None or self._redis_url != url:
                self._redis = redis.Redis.from_url(url, socket_timeout=0.25, socket_connect_timeout=0.25)
                self._redis_url = url
            window = int(time.time() // 60)
            k = f"rl:{cls}:{client}:{window}"
            n = self._redis.incr(k)
            if n == 1:
                self._redis.expire(k, 70)
            return n <= limit, 60 - int(time.time() % 60)
        except Exception:
            return True, 1

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        s = get_settings()
        if scope["type"] != "http" or not s.rate_limit_enabled:
            return await self.app(scope, receive, send)
        path = scope["path"]
        is_auth = path.startswith(f"{s.api_prefix}/auth/")
        limit = s.rate_limit_auth_per_minute if is_auth else s.rate_limit_per_minute
        client = (scope.get("client") or ("anon", 0))[0]
        key = (client, "auth" if is_auth else "api")
        if s.redis_url:
            allowed, retry = self._redis_hit(s.redis_url, client, key[1], limit)
            if not allowed:
                resp = JSONResponse({"error": {"code": "rate_limited", "message": "Too many requests", "details": None}}, status_code=429, headers={"Retry-After": str(retry)})
                return await resp(scope, receive, send)
            return await self.app(scope, receive, send)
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
