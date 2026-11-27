"""Agent orchestration (spec section 5).

Example: Agent A requests a research service; the backend discovers providers; Agent B accepts; a payment
agreement is created; escrow is funded; Agent B performs the work; execution events are recorded;
verification evaluates the output; authorized payment settles.

This orchestrator drives that sequence through the public API so the very same path is exercised by tests,
demos and external integrations. Each step is individually idempotent, so a run can be resumed after a crash.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from app.agents.consumer_agent import ConsumerAgent
from app.agents.provider_agent import ProviderAgent


@dataclass
class WorkflowResult:
    task: dict
    escrow: dict
    verification: dict | None
    final_escrow_status: str


class Orchestrator:
    def __init__(self, consumer: ConsumerAgent, provider: ProviderAgent):
        self.consumer, self.provider = consumer, provider

    def run_service_request(
        self, service_type: str, budget: str, task_input: dict[str, Any], verification_spec: dict[str, Any] | None = None,
        fund_tx_hash: str | None = None,
    ) -> WorkflowResult:
        task = self.consumer.request_service(
            service_type, budget, provider_agent_id=self.provider.agent_id, task_input=task_input, verification_spec=verification_spec
        )
        task = self.provider.accept(task["id"])
        escrow = self.consumer.open_escrow(task["id"])
        funded = self.consumer.fund(escrow["id"], fund_tx_hash)
        escrow = funded["escrow"]
        if escrow["status"] not in ("FUNDED", "TASK_IN_PROGRESS"):
            # funding transaction still awaiting confirmations: caller resumes later with the same ids
            return WorkflowResult(task, escrow, None, escrow["status"])
        task = self.consumer.api.get(f"/tasks/{task['id']}")
        done = self.provider.perform(task)
        escrow = self.consumer.api.get(f"/escrows/{escrow['id']}")
        return WorkflowResult(done["task"], escrow, done["verification"], escrow["status"])
