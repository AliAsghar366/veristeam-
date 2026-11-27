from __future__ import annotations

from typing import Any, Literal

from pydantic import Field

from app.core.config import get_settings
from app.schemas.common import Amount, Schema


class PricingModel(Schema):
    type: Literal["fixed", "time", "resource"] = "fixed"
    currency: str = Field(default_factory=lambda: get_settings().native_currency)
    fixed_price: Amount | None = None
    rate: Amount | None = None  # per `unit`
    unit: str = "second"
    unit_prices: dict[str, Amount] = Field(default_factory=dict)


class SpendingPermissions(Schema):
    max_per_task: Amount | None = None  # in the chain's native currency
    max_per_task_by_currency: dict[str, Amount] = Field(default_factory=dict)  # e.g. {"USDC": "50"}
    allowed_categories: list[str] = Field(default_factory=list)
    blocked_agents: list[str] = Field(default_factory=list)


class AgentCreate(Schema):
    name: str = Field(min_length=2, max_length=120)
    description: str = Field(default="", max_length=2000)
    category: str = Field(min_length=2, max_length=80)
    endpoint: str | None = Field(default=None, max_length=500)
    wallet_address: str
    pricing_model: PricingModel = Field(default_factory=PricingModel)
    spending_permissions: SpendingPermissions = Field(default_factory=SpendingPermissions)


class AgentUpdate(Schema):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    category: str | None = Field(default=None, min_length=2, max_length=80)
    endpoint: str | None = Field(default=None, max_length=500)
    pricing_model: PricingModel | None = None
    spending_permissions: SpendingPermissions | None = None
    status: Literal["active", "inactive", "suspended"] | None = None


class AgentPublic(Schema):
    id: str
    name: str
    description: str
    category: str
    endpoint: str | None
    wallet_address: str
    pricing_model: dict[str, Any]
    status: str
    created_at: str


class AgentOwnerView(AgentPublic):
    owner_id: str
    spending_permissions: dict[str, Any]
    api_key_prefix: str | None
    updated_at: str


class AgentRegistered(AgentOwnerView):
    api_key: str | None = Field(default=None, description="Shown once. Store it securely; only a hash is kept.")
