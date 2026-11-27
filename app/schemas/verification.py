from __future__ import annotations

from typing import Any

from app.schemas.common import Schema


class VerificationCreate(Schema):
    task_id: str


class VerificationOut(Schema):
    id: str
    task_id: str
    execution_id: str
    method: str
    status: str
    artifact_hash: str | None
    evidence_reference: str | None
    result: dict[str, Any]
    created_at: str
    verified_at: str | None
