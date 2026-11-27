from __future__ import annotations

from fastapi import Depends, Header, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import Unauthorized
from app.core.permissions import Principal
from app.core.security import decode_access_token, hash_api_key
from app.db import get_db
from app.models.entities import Agent, User
from app.models.enums import AgentStatus


def resolve_principal(db: Session, authorization: str | None, api_key: str | None) -> Principal:
    if authorization:
        scheme, _, token = authorization.partition(" ")
        if scheme.lower() != "bearer" or not token:
            raise Unauthorized("Invalid Authorization header")
        claims = decode_access_token(token)
        user = db.get(User, claims["sub"])
        if not user:
            raise Unauthorized("Unknown user")
        return Principal(user_id=user.id, role=user.role)
    if api_key:
        agent = db.scalar(select(Agent).where(Agent.api_key_hash == hash_api_key(api_key)))
        if not agent or agent.status in (AgentStatus.suspended.value,):
            raise Unauthorized("Invalid agent API key")
        owner = db.get(User, agent.owner_id)
        # agent keys never carry admin privileges
        return Principal(user_id=agent.owner_id, role="developer" if owner else "developer", agent_id=agent.id)
    raise Unauthorized("Authentication required")


def get_principal(
    db: Session = Depends(get_db),
    authorization: str | None = Header(default=None),
    x_api_key: str | None = Header(default=None),
) -> Principal:
    return resolve_principal(db, authorization, x_api_key)


def get_user(principal: Principal = Depends(get_principal), db: Session = Depends(get_db)) -> User:
    principal.require_user_session()
    return db.get(User, principal.user_id)


class Pagination:
    def __init__(self, limit: int = Query(25, ge=1, le=100), offset: int = Query(0, ge=0)):
        self.limit, self.offset = limit, offset


def page(items: list, total: int, p: Pagination) -> dict:
    return {"items": items, "total": total, "limit": p.limit, "offset": p.offset}
