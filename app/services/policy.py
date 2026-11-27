"""Agent spending policy enforcement (spec: 'enforce spending policies')."""
from __future__ import annotations

from app.core.errors import Forbidden
from app.models.entities import Agent
from app.utils.money import format_amount, parse_amount


def enforce_spending_policy(payer: Agent, provider: Agent, amount: int, currency: str) -> None:
    perms = payer.spending_permissions or {}
    from app.core.config import get_settings

    by_cur = perms.get("max_per_task_by_currency") or {}
    max_per_task = by_cur.get(currency) or (perms.get("max_per_task") if currency == get_settings().native_currency else None)
    if max_per_task is not None and amount > parse_amount(max_per_task, currency):
        raise Forbidden(
            f"Amount {format_amount(amount, currency)} {currency} exceeds the payer agent's per-task spending limit of {max_per_task} {currency}",
            code="spending_policy_violation",
        )
    allowed = perms.get("allowed_categories")
    if allowed and provider.category not in allowed:
        raise Forbidden(
            f"Payer agent is not permitted to purchase services in category '{provider.category}'",
            code="spending_policy_violation",
        )
    blocked = perms.get("blocked_agents") or []
    if provider.id in blocked:
        raise Forbidden("Payer agent is not permitted to transact with this provider", code="spending_policy_violation")
