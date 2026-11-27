from __future__ import annotations

import ipaddress
from urllib.parse import urlparse

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.blockchain import contracts as C
from app.core.config import get_settings
from app.core.errors import AppError, Conflict, Forbidden, NotFound, Unprocessable
from app.core.permissions import Principal
from app.core.security import generate_api_key, normalize_address
from app.models.entities import Agent, Wallet
from app.models.enums import WS_AGENT_STATUS_CHANGED, AgentStatus
from app.schemas.agent import AgentCreate, AgentUpdate
from app.services.audit_service import audit
from app.services.chain_service import submit_tx
from app.utils.ids import new_id, to_bytes32_hex
from app.utils.money import parse_amount
from app.websocket.manager import queue_event

_CHAIN_STATUS = {
    AgentStatus.pending.value: 1,
    AgentStatus.active.value: 2,
    AgentStatus.suspended.value: 3,
    AgentStatus.inactive.value: 4,
}


def validate_endpoint(endpoint: str | None) -> str | None:
    """Restrict endpoints (SSRF / network-limiting): http(s) only, no credentials, no private hosts in production."""
    if not endpoint:
        return None
    u = urlparse(endpoint)
    if u.scheme not in ("http", "https") or not u.hostname or u.username or u.password:
        raise Unprocessable("Endpoint must be an http(s) URL without credentials", code="invalid_endpoint")
    if get_settings().app_env == "production":
        if u.scheme != "https":
            raise Unprocessable("Endpoint must use https in production", code="invalid_endpoint")
        host = u.hostname
        blocked = host == "localhost" or host.endswith(".local") or host.endswith(".internal")
        try:
            ip = ipaddress.ip_address(host)
            blocked = blocked or ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved
        except ValueError:
            pass
        if blocked:
            raise Unprocessable("Endpoint host is not allowed", code="invalid_endpoint")
    return endpoint


def _validate_pricing(pricing: dict) -> dict:
    cur = pricing.get("currency") or get_settings().native_currency
    for key in ("fixed_price", "rate"):
        if pricing.get(key) is not None:
            parse_amount(pricing[key], cur, allow_zero=False)
    for price in (pricing.get("unit_prices") or {}).values():
        parse_amount(price, cur)
    if pricing.get("type") == "fixed" and pricing.get("fixed_price") is None:
        raise Unprocessable("fixed pricing requires fixed_price", code="invalid_pricing")
    if pricing.get("type") == "time" and pricing.get("rate") is None:
        raise Unprocessable("time pricing requires rate", code="invalid_pricing")
    if pricing.get("type") == "resource" and not pricing.get("unit_prices"):
        raise Unprocessable("resource pricing requires unit_prices", code="invalid_pricing")
    return pricing


def _validate_permissions(perms: dict) -> dict:
    if perms.get("max_per_task") is not None:
        parse_amount(perms["max_per_task"], get_settings().native_currency)
    for cur, v in (perms.get("max_per_task_by_currency") or {}).items():
        parse_amount(v, cur)
    return perms


def get_agent(db: Session, agent_id: str, *, for_update: bool = False) -> Agent:
    q = select(Agent).where(Agent.id == agent_id)
    if for_update:
        q = q.with_for_update()
    agent = db.scalar(q)
    if not agent:
        raise NotFound("Agent not found", code="agent_not_found")
    return agent


def _anchor(db: Session, agent: Agent, function: str, args: list, actor_id: str) -> None:
    """Best-effort on-chain anchoring: the registry mirrors identity but is not required for off-chain use."""
    try:
        submit_tx(
            db, contract=C.AGENT_REGISTRY, function=function, args=args, tx_type=f"agent_{function}",
            audience=[agent.owner_id], resource_type="agent", resource_id=agent.id, actor_id=actor_id,
        )
    except AppError as exc:
        audit(db, actor_id, "agent.chain_anchor_failed", "agent", agent.id, error=exc.message)


def register_agent(db: Session, principal: Principal, data: AgentCreate) -> tuple[Agent, str]:
    principal.require_user_session()
    address = normalize_address(data.wallet_address)
    chain_id = get_settings().chain_id
    wallet = db.scalar(select(Wallet).where(Wallet.address == address, Wallet.chain_id == chain_id))
    if not wallet or wallet.user_id != principal.user_id or not wallet.verified_at:
        raise Forbidden(
            "Wallet ownership has not been verified for this account. Complete the signature challenge first.",
            code="wallet_not_verified",
        )
    pricing = _validate_pricing(data.pricing_model.model_dump(exclude_none=True))
    perms = _validate_permissions(data.spending_permissions.model_dump(exclude_none=True))
    endpoint = validate_endpoint(data.endpoint)
    if db.scalar(select(func.count()).select_from(Agent).where(Agent.owner_id == principal.user_id, Agent.name == data.name)):
        raise Conflict("You already have an agent with this name", code="agent_name_taken")

    plaintext, key_hash, prefix = generate_api_key()
    agent = Agent(
        id=new_id("agent"), owner_id=principal.user_id, name=data.name, description=data.description,
        category=data.category.lower(), endpoint=endpoint, wallet_address=address,
        pricing_model=pricing, spending_permissions=perms,
        status=AgentStatus.active.value,  # wallet ownership verified -> discoverable
        api_key_hash=key_hash, api_key_prefix=prefix,
    )
    db.add(agent)
    db.flush()
    audit(db, principal.user_id, "agent.register", "agent", agent.id, wallet=address)
    _anchor(db, agent, "registerAgent", [to_bytes32_hex(agent.id), address, to_bytes32_hex(agent.name), 2], principal.user_id)
    queue_event(db, WS_AGENT_STATUS_CHANGED, agent.id, agent.status, [agent.owner_id], {"previous_status": None})
    return agent, plaintext


def list_agents(
    db: Session, principal: Principal, *, mine: bool, category: str | None, status: str | None, limit: int, offset: int
) -> tuple[list[Agent], int]:
    q = select(Agent)
    if mine:
        q = q.where(Agent.owner_id == principal.user_id)
    else:
        # Discovery: only active agents are public (plus the caller's own agents in any status).
        q = q.where((Agent.status == AgentStatus.active.value) | (Agent.owner_id == principal.user_id))
        if principal.is_admin:
            q = select(Agent)
    if category:
        q = q.where(Agent.category == category.lower())
    if status:
        q = q.where(Agent.status == status)
    total = db.scalar(select(func.count()).select_from(q.subquery())) or 0
    items = db.scalars(q.order_by(Agent.created_at.desc()).limit(limit).offset(offset)).all()
    return list(items), total


def can_view_full(principal: Principal, agent: Agent) -> bool:
    return principal.is_admin or agent.owner_id == principal.user_id


def get_visible_agent(db: Session, principal: Principal, agent_id: str) -> Agent:
    agent = get_agent(db, agent_id)
    if agent.status != AgentStatus.active.value and not can_view_full(principal, agent):
        raise NotFound("Agent not found", code="agent_not_found")
    return agent


def update_agent(db: Session, principal: Principal, agent_id: str, data: AgentUpdate) -> Agent:
    agent = get_agent(db, agent_id, for_update=True)
    principal.require_agent(agent, "modify this agent")
    patch = data.model_dump(exclude_unset=True)
    previous = agent.status

    if "status" in patch and patch["status"] is not None:
        new = patch["status"]
        if new == AgentStatus.suspended.value:
            principal.require_admin()
        elif agent.status == AgentStatus.suspended.value and not principal.is_admin:
            raise Forbidden("Suspended agents can only be reinstated by an administrator", code="agent_suspended")
        agent.status = new
    if "name" in patch and patch["name"]:
        agent.name = patch["name"]
    if "description" in patch and patch["description"] is not None:
        agent.description = patch["description"]
    if "category" in patch and patch["category"]:
        agent.category = patch["category"].lower()
    if "endpoint" in patch:
        agent.endpoint = validate_endpoint(patch["endpoint"])
    if data.pricing_model is not None:
        agent.pricing_model = _validate_pricing(data.pricing_model.model_dump(exclude_none=True))
    if data.spending_permissions is not None:
        agent.spending_permissions = _validate_permissions(data.spending_permissions.model_dump(exclude_none=True))
    db.flush()
    audit(db, principal.user_id, "agent.update", "agent", agent.id, fields=sorted(patch))
    if agent.status != previous:
        queue_event(db, WS_AGENT_STATUS_CHANGED, agent.id, agent.status, [agent.owner_id], {"previous_status": previous})
        _anchor(db, agent, "setStatus", [to_bytes32_hex(agent.id), _CHAIN_STATUS[agent.status]], principal.user_id)
    return agent


def rotate_api_key(db: Session, principal: Principal, agent_id: str) -> tuple[Agent, str]:
    principal.require_user_session()
    agent = get_agent(db, agent_id, for_update=True)
    principal.require_agent(agent, "rotate this agent's key")
    plaintext, key_hash, prefix = generate_api_key()
    agent.api_key_hash, agent.api_key_prefix = key_hash, prefix
    audit(db, principal.user_id, "agent.rotate_key", "agent", agent.id)
    return agent, plaintext


def discover_services(
    db: Session, *, category: str | None, max_price: str | None, q: str | None, limit: int, offset: int
) -> tuple[list[Agent], int]:
    query = select(Agent).where(Agent.status == AgentStatus.active.value)
    if category:
        query = query.where(Agent.category == category.lower())
    if q:
        like = f"%{q.lower()}%"
        query = query.where(func.lower(Agent.name).like(like) | func.lower(Agent.description).like(like))
    agents = list(db.scalars(query.order_by(Agent.created_at.desc())).all())
    if max_price is not None:
        cap = parse_amount(max_price, get_settings().native_currency)
        kept = []
        for a in agents:
            pm = a.pricing_model or {}
            price = pm.get("fixed_price") or pm.get("rate")
            if price is None or parse_amount(price, pm.get("currency") or get_settings().native_currency, allow_zero=True) <= cap:
                kept.append(a)
        agents = kept
    return agents[offset : offset + limit], len(agents)
