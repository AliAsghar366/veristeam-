from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.dependencies import Pagination, get_principal, page
from app.core.idempotency import IdempotentRoute
from app.core.permissions import Principal
from app.db import get_db
from app.schemas.agent import AgentCreate, AgentOwnerView, AgentPublic, AgentRegistered, AgentUpdate
from app.schemas.serializers import agent_owner, agent_public
from app.services import agent_service

router = APIRouter(prefix="/agents", tags=["Agents"], route_class=IdempotentRoute)


def _view(principal: Principal, a):
    return agent_owner(a) if agent_service.can_view_full(principal, a) else agent_public(a)


@router.get("", summary="List agents")
def list_agents(
    mine: bool = False, category: str | None = None, status: str | None = Query(None, pattern="^(pending|active|suspended|inactive)$"),
    p: Pagination = Depends(), principal: Principal = Depends(get_principal), db: Session = Depends(get_db),
):
    items, total = agent_service.list_agents(db, principal, mine=mine, category=category, status=status, limit=p.limit, offset=p.offset)
    return page([_view(principal, a) for a in items], total, p)


@router.post("", response_model=AgentRegistered, status_code=201, summary="Register agent")
def register_agent(body: AgentCreate, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    agent, key = agent_service.register_agent(db, principal, body)
    db.commit()
    return agent_owner(agent, api_key=key)


@router.get("/{agent_id}", response_model=AgentOwnerView | AgentPublic, summary="Agent details")
def get_agent(agent_id: str, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    return _view(principal, agent_service.get_visible_agent(db, principal, agent_id))


@router.patch("/{agent_id}", response_model=AgentOwnerView, summary="Update metadata")
def update_agent(agent_id: str, body: AgentUpdate, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    agent = agent_service.update_agent(db, principal, agent_id, body)
    db.commit()
    return agent_owner(agent)


@router.post("/{agent_id}/rotate-key", response_model=AgentRegistered, summary="Rotate the agent API key")
def rotate_key(agent_id: str, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    agent, key = agent_service.rotate_api_key(db, principal, agent_id)
    db.commit()
    return agent_owner(agent, api_key=key)
