"""`Idempotency-Key` support for POST endpoints.

The first request with a key executes and its response is stored; retries with the same key and
identical payload replay the stored response; the same key with a different payload is rejected.
"""
from __future__ import annotations

import hashlib
import json
from typing import Callable

from fastapi import Request, Response
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from starlette.concurrency import run_in_threadpool

from app.db import SessionLocal
from app.models.entities import IdempotencyRecord
from app.utils.ids import new_id


def _scope(request: Request) -> str:
    cred = request.headers.get("authorization") or request.headers.get("x-api-key") or (request.client.host if request.client else "anon")
    return hashlib.sha256(str(cred).encode()).hexdigest()


def _claim(scope: str, key: str, req_hash: str) -> tuple[str, IdempotencyRecord | None]:
    with SessionLocal() as db:
        rec = IdempotencyRecord(id=new_id("idem"), scope=scope, key=key, request_hash=req_hash)
        db.add(rec)
        try:
            db.commit()
            return "new", None
        except IntegrityError:
            db.rollback()
            existing = db.scalar(select(IdempotencyRecord).where(IdempotencyRecord.scope == scope, IdempotencyRecord.key == key))
            return "existing", existing


def _store(scope: str, key: str, status: int, body: str) -> None:
    with SessionLocal() as db:
        rec = db.scalar(select(IdempotencyRecord).where(IdempotencyRecord.scope == scope, IdempotencyRecord.key == key))
        if rec:
            rec.status_code, rec.response_body = status, body
            db.commit()


def _release(scope: str, key: str) -> None:
    with SessionLocal() as db:
        db.execute(delete(IdempotencyRecord).where(IdempotencyRecord.scope == scope, IdempotencyRecord.key == key))
        db.commit()


class IdempotentRoute(APIRoute):
    def get_route_handler(self) -> Callable:
        original = super().get_route_handler()

        async def handler(request: Request) -> Response:
            key = request.headers.get("idempotency-key")
            if request.method != "POST" or not key:
                return await original(request)
            if len(key) > 120:
                return JSONResponse({"error": {"code": "invalid_idempotency_key", "message": "Idempotency-Key too long", "details": None}}, status_code=422)
            body = await request.body()
            scope = _scope(request)
            req_hash = hashlib.sha256(request.url.path.encode() + b"\0" + body).hexdigest()
            state, existing = await run_in_threadpool(_claim, scope, key, req_hash)
            if state == "existing":
                if existing is None or existing.request_hash != req_hash:
                    return JSONResponse({"error": {"code": "idempotency_key_reuse", "message": "Idempotency-Key was already used with a different request", "details": None}}, status_code=422)
                if existing.status_code is None:
                    return JSONResponse({"error": {"code": "request_in_progress", "message": "A request with this Idempotency-Key is still in progress", "details": None}}, status_code=409)
                return Response(content=existing.response_body, status_code=existing.status_code, media_type="application/json", headers={"Idempotency-Replayed": "true"})
            try:
                response = await original(request)
            except Exception:
                await run_in_threadpool(_release, scope, key)
                raise
            if response.status_code >= 500:
                await run_in_threadpool(_release, scope, key)
            else:
                await run_in_threadpool(_store, scope, key, response.status_code, bytes(response.body).decode())
            return response

        return handler
