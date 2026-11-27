"""Reference provider agent: accepts tasks addressed to it, performs work, submits verifiable evidence.

Agents are treated as UNTRUSTED by the platform: nothing they claim moves money until verification
and the escrow contract allow it.
"""
from __future__ import annotations

from typing import Any, Callable

from app.agents.client import VeriStreamClient

Handler = Callable[[dict[str, Any]], Any]


class ProviderAgent:
    def __init__(self, client: VeriStreamClient, agent_id: str, handler: Handler):
        self.api, self.agent_id, self.handler = client, agent_id, handler

    def accept(self, task_id: str) -> dict:
        return self.api.post(f"/tasks/{task_id}/accept")

    def perform(self, task: dict) -> dict:
        """Run the handler on the task input and submit the output as evidence."""
        output = self.handler(task["input"])
        return self.api.post(f"/tasks/{task['id']}/complete", {"execution_id": task["execution_id"], "output": output})

    def report_usage(self, stream_id: str, event_id: str, quantity: str) -> dict:
        return self.api.post(f"/streams/{stream_id}/usage", {"event_id": event_id, "quantity": quantity})
