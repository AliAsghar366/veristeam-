from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any

from pydantic import BaseModel, ConfigDict, Field, field_validator
from pydantic.functional_validators import BeforeValidator


def _reject_float(v: Any) -> Any:
    if isinstance(v, (float, bool)):
        raise ValueError("monetary values must be decimal strings (e.g. \"0.01\"), not numbers")
    return v if isinstance(v, str) else str(v)


# Decimal string; floats are rejected outright to prevent binary-float money bugs.
Amount = Annotated[str, BeforeValidator(_reject_float), Field(max_length=100)]


class Schema(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra="forbid")


class Page(Schema):
    items: list[Any]
    total: int
    limit: int
    offset: int


def iso(dt: datetime | None) -> str | None:
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ") if dt else None
