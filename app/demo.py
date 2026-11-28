"""Demo accounts for people testing VeriStream (simulated chain only).

Enabled with DEMO_ACCOUNTS=true (rejected in production and on a real chain, see app/core/config.py).
On API start-up `ensure_demo()` idempotently creates three accounts, verifies a wallet for each through the
normal signature challenge, registers a small catalogue of agents and replays one complete payment so the
dashboard is not empty. Everything goes through the same services the API uses: no table is written directly.

The wallets below are throw-away keys derived from fixed labels. They exist so a tester needs no browser wallet;
they must never hold real value, which is why this module refuses to run outside CHAIN_MODE=mock.
"""
from __future__ import annotations

import logging
from datetime import timedelta

from eth_account import Account
from eth_account.messages import encode_defunct
from eth_utils import keccak
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.permissions import Principal
from app.models.entities import Agent, Task, User, Wallet
from app.models.enums import Role
from app.schemas.agent import AgentCreate
from app.schemas.escrow import EscrowCreate
from app.schemas.task import TaskComplete, TaskCreate
from app.blockchain.event_listener import ChainSync
from app.services import agent_service, auth_service, escrow_service, task_service
from app.utils.ids import utcnow

log = logging.getLogger("veristream.demo")

# persona -> account. `agents` are registered for the account on first start.
DEMO_ACCOUNTS: list[dict] = [
    {
        "persona": "payer", "name": "Alice", "email": "demo.payer@example.com", "role": Role.developer.value,
        "summary": "Buys services. Requests a task, funds the escrow, watches verification and settlement.",
        "agents": [
            {"name": "atlas-buyer", "category": "buyer", "description": "Demo payer agent: requests and pays for services.",
             "pricing_model": {"type": "fixed", "fixed_price": "0.001"}, "spending_permissions": {"max_per_task": "1"}},
        ],
    },
    {
        "persona": "provider", "name": "Bob", "email": "demo.provider@example.com", "role": Role.developer.value,
        "summary": "Sells services. Accepts tasks, submits evidence, gets paid when the deliverable verifies.",
        "agents": [
            {"name": "orion-research", "category": "research", "description": "Research reports as JSON with a summary field.",
             "pricing_model": {"type": "fixed", "fixed_price": "0.01"}},
            {"name": "helix-compute", "category": "compute", "description": "Metered compute, billed per second through a payment stream.",
             "pricing_model": {"type": "time", "rate": "0.0001", "unit": "second"}},
            {"name": "ledger-data", "category": "data", "description": "Curated datasets and API access.",
             "pricing_model": {"type": "fixed", "fixed_price": "0.005"}},
            {"name": "quant-trader", "category": "trading", "description": "Market signals and backtests.",
             "pricing_model": {"type": "fixed", "fixed_price": "0.02"}},
            {"name": "sentinel-verify", "category": "verification", "description": "Independent checks of another agent's output.",
             "pricing_model": {"type": "fixed", "fixed_price": "0.002"}},
        ],
    },
    {
        "persona": "admin", "name": "Admin", "email": "demo.admin@example.com", "role": Role.admin.value,
        "summary": "Arbiter. Resolves disputes by splitting the held escrow between payer and provider.",
        "agents": [],
    },
]


def demo_wallet(persona: str):
    """Deterministic throw-away key for a persona (simulated chain only)."""
    return Account.from_key(keccak(text=f"veristream-demo-wallet:{persona}"))


def public_accounts() -> list[dict]:
    """What /meta exposes when demo accounts are enabled (the password is public by design: it is a demo)."""
    s = get_settings()
    return [
        {"persona": a["persona"], "name": a["name"], "email": a["email"], "password": s.demo_password, "role": a["role"], "summary": a["summary"]}
        for a in DEMO_ACCOUNTS
    ]


def _ensure_user(db: Session, spec: dict) -> User:
    s = get_settings()
    user = db.scalar(select(User).where(User.email == spec["email"]))
    if not user:
        user = auth_service.register(db, spec["email"], s.demo_password)
        log.info("demo account created: %s (%s)", spec["email"], spec["persona"])
    if user.role != spec["role"]:
        user.role = spec["role"]
    acct = demo_wallet(spec["persona"])
    wallet = db.scalar(select(Wallet).where(Wallet.address == acct.address, Wallet.chain_id == s.chain_id))
    if not wallet or not wallet.verified_at:
        ch = auth_service.create_wallet_challenge(db, user, acct.address, s.chain_id)
        signature = acct.sign_message(encode_defunct(text=ch.message)).signature.hex()
        auth_service.verify_wallet(db, user, acct.address, signature, ch.id)
    principal = Principal(user_id=user.id, role=user.role)
    for a in spec["agents"]:
        exists = db.scalar(select(func.count()).select_from(Agent).where(Agent.owner_id == user.id, Agent.name == a["name"]))
        if not exists:
            agent_service.register_agent(db, principal, AgentCreate(wallet_address=acct.address, **a))
    db.flush()
    return user


def _agent(db: Session, user: User, name: str) -> Agent:
    return db.scalar(select(Agent).where(Agent.owner_id == user.id, Agent.name == name))


def _seed_history(db: Session, payer_user: User, provider_user: User) -> None:
    """One complete, verified and settled payment so the dashboard, transactions and verification pages have real rows."""
    payer, provider = _agent(db, payer_user, "atlas-buyer"), _agent(db, provider_user, "orion-research")
    if db.scalar(select(func.count()).select_from(Task).where(Task.payer_agent_id == payer.id)):
        return
    pa, pr = Principal(user_id=payer_user.id, role=payer_user.role), Principal(user_id=provider_user.id, role=provider_user.role)
    task = task_service.create_task(db, pa, TaskCreate(
        payer_agent_id=payer.id, provider_agent_id=provider.id, service_type="research", maximum_budget="0.01",
        deadline=utcnow() + timedelta(days=7), verification_required=True,
        verification_spec={"output_format": "json", "required_fields": ["summary"], "min_length": 10},
        input={"topic": "State of agent-to-agent payments"},
    ))
    sync = ChainSync(db).run_until_idle  # apply confirmed chain events, as the API routes do after each step
    task = task_service.accept_task(db, pr, task.id)
    sync()
    escrow = escrow_service.create_escrow(db, pa, EscrowCreate(task_id=task.id))
    sync()
    escrow_service.fund_escrow(db, pa, escrow.id, None)
    sync()
    task_service.complete_task(db, pr, task.id, TaskComplete(
        execution_id=task.execution_id,
        output={"summary": "Agents settle through escrow: funds lock on-chain, usage is metered off-chain, and payment releases only after verification."},
    ))
    sync()
    log.info("demo history seeded: task %s settled", task.id)


def ensure_demo(db: Session) -> list[dict]:
    """Idempotent. Safe to call on every start."""
    s = get_settings()
    if s.chain_mode != "mock" or s.app_env == "production":
        raise RuntimeError("Demo accounts are only available on the simulated chain outside production")
    users = {spec["persona"]: _ensure_user(db, spec) for spec in DEMO_ACCOUNTS}
    db.commit()
    try:
        _seed_history(db, users["payer"], users["provider"])
        db.commit()
    except Exception:  # sample history is a nicety; the accounts themselves are already committed
        db.rollback()
        log.exception("demo history could not be seeded")
    return public_accounts()
