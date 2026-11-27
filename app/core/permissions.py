"""Authorization helpers. Ownership is always evaluated server-side; the frontend is never trusted."""
from __future__ import annotations

from dataclasses import dataclass

from app.core.errors import Forbidden
from app.models.entities import Agent
from app.models.enums import Role


@dataclass(frozen=True)
class Principal:
    """The authenticated caller: a developer (JWT) or a single agent (API key)."""

    user_id: str
    role: str
    agent_id: str | None = None  # set when authenticated with an agent API key

    @property
    def is_admin(self) -> bool:
        return self.role == Role.admin.value

    def acts_for(self, agent: Agent) -> bool:
        if self.is_admin:
            return True
        if agent.owner_id != self.user_id:
            return False
        return self.agent_id is None or self.agent_id == agent.id

    def require_agent(self, agent: Agent, action: str = "act for this agent") -> None:
        if not self.acts_for(agent):
            raise Forbidden(f"You are not allowed to {action}")

    def require_admin(self) -> None:
        if not self.is_admin:
            raise Forbidden("Administrator privileges required")

    def require_user_session(self) -> None:
        """Operations like wallet linking must come from a developer session, not an agent key."""
        if self.agent_id is not None:
            raise Forbidden("This operation requires a developer session, not an agent API key")
