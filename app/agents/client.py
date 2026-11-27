"""Minimal typed HTTP client for the VeriStream API (used by the reference agents and demos)."""
from __future__ import annotations

from typing import Any

import httpx


class APIError(RuntimeError):
    def __init__(self, status: int, body: Any):
        super().__init__(f"{status}: {body}")
        self.status, self.body = status, body


class VeriStreamClient:
    def __init__(self, http: httpx.Client, *, api_key: str | None = None, token: str | None = None, prefix: str = "/api/v1"):
        self.http, self.prefix = http, prefix
        self.headers = {"X-API-Key": api_key} if api_key else {"Authorization": f"Bearer {token}"}

    def _call(self, method: str, path: str, **kw) -> Any:
        r = self.http.request(method, f"{self.prefix}{path}", headers={**self.headers, **kw.pop("headers", {})}, **kw)
        if r.status_code >= 400:
            raise APIError(r.status_code, r.json() if r.content else None)
        return r.json()

    def get(self, path: str, **kw): return self._call("GET", path, **kw)
    def post(self, path: str, json: Any = None, **kw): return self._call("POST", path, json=json, **kw)
