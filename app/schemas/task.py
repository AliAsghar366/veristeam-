from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import Field, field_validator

from app.core.config import get_settings
from app.schemas.common import Amount, Schema


class TaskCreate(Schema):
    request_id: str | None = Field(default=None, max_length=80)
    payer_agent_id: str
    provider_agent_id: str | None = None  # omitted -> backend discovers the cheapest matching provider
    service_type: str = Field(min_length=2, max_length=80)
    maximum_budget: Amount
    currency: str = Field(default_factory=lambda: get_settings().native_currency)
    verification_required: bool = True
    deadline: datetime
    payment_mode: Literal["fixed", "stream"] = "fixed"
    verification_spec: dict[str, Any] = Field(default_factory=dict)
    input: dict[str, Any] = Field(default_factory=dict)

    @field_validator("deadline")
    @classmethod
    def _aware(cls, v: datetime) -> datetime:
        if v.tzinfo is None:
            raise ValueError("deadline must include a timezone (use UTC, e.g. 2026-12-01T12:00:00Z)")
        return v


class TaskComplete(Schema):
    execution_id: str
    output: Any
    artifact_hash: str | None = Field(default=None, pattern=r"^0x[0-9a-fA-F]{64}$")
    completed_at: datetime | None = None
    notes: str | None = Field(default=None, max_length=2000)


class TaskOut(Schema):
    id: str
    request_id: str | None
    payer_agent_id: str
    provider_agent_id: str
    service_type: str
    maximum_budget: str
    maximum_budget_base_units: str
    currency: str
    status: str
    payment_mode: str
    verification_required: bool
    deadline: str
    execution_id: str | None
    input: dict[str, Any]
    result: dict[str, Any] | None
    escrow_id: str | None = None
    verification_id: str | None = None
    created_at: str
    accepted_at: str | None
    completed_at: str | None


class TaskCompleted(Schema):
    task: TaskOut
    verification: "VerificationOut | None" = None


from app.schemas.verification import VerificationOut  # noqa: E402

TaskCompleted.model_rebuild()
