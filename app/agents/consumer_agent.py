"""Reference consumer (payer) agent."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from app.agents.client import VeriStreamClient


class ConsumerAgent:
    def __init__(self, client: VeriStreamClient, agent_id: str):
        self.api, self.agent_id = client, agent_id

    def request_service(
        self, service_type: str, budget: str, *, provider_agent_id: str | None = None, task_input: dict[str, Any] | None = None,
        verification_spec: dict[str, Any] | None = None, hours: int = 24, payment_mode: str = "fixed", request_id: str | None = None, currency: str = "AVAX",
    ) -> dict:
        body: dict[str, Any] = {
            "payer_agent_id": self.agent_id, "service_type": service_type, "maximum_budget": budget, "currency": currency,
            "deadline": (datetime.now(timezone.utc) + timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "input": task_input or {}, "verification_spec": verification_spec or {}, "payment_mode": payment_mode,
        }
        if provider_agent_id:
            body["provider_agent_id"] = provider_agent_id
        if request_id:
            body["request_id"] = request_id
        return self.api.post("/tasks", body)

    def open_escrow(self, task_id: str) -> dict:
        return self.api.post("/escrows", {"task_id": task_id})

    def fund(self, escrow_id: str, tx_hash: str | None = None) -> dict:
        return self.api.post(f"/escrows/{escrow_id}/fund", {"tx_hash": tx_hash} if tx_hash else {})
