from __future__ import annotations

from datetime import timedelta

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.blockchain import contracts as C
from app.core.config import get_settings
from app.core.errors import Conflict, Forbidden, NotFound, Unprocessable
from app.core.permissions import Principal
from app.models.entities import Agent, Escrow, Task, Verification
from app.models.enums import AgentStatus, EscrowStatus, TaskStatus
from app.schemas.task import TaskComplete, TaskCreate
from app.services.agent_service import get_agent
from app.services.audit_service import audit
from app.services.chain_service import submit_tx
from app.services.policy import enforce_spending_policy
from app.utils.ids import new_id, to_bytes32_hex, utcnow
from app.utils.money import parse_amount
from app.verification.engine import artifact_hash_of


def get_task(db: Session, task_id: str, *, for_update: bool = False) -> Task:
    q = select(Task).where(Task.id == task_id)
    if for_update:
        q = q.with_for_update()
    t = db.scalar(q)
    if not t:
        raise NotFound("Task not found", code="task_not_found")
    return t


def participant_owner_ids(db: Session, task: Task) -> list[str]:
    ids = db.scalars(select(Agent.owner_id).where(Agent.id.in_([task.payer_agent_id, task.provider_agent_id]))).all()
    return list(set(ids))


def visible_task(db: Session, principal: Principal, task_id: str) -> Task:
    t = get_task(db, task_id)
    if principal.is_admin:
        return t
    owners = participant_owner_ids(db, t)
    if principal.user_id not in owners or (
        principal.agent_id and principal.agent_id not in (t.payer_agent_id, t.provider_agent_id)
    ):
        raise NotFound("Task not found", code="task_not_found")  # do not leak existence
    return t


def list_tasks(db: Session, principal: Principal, *, status: str | None, role: str | None, limit: int, offset: int):
    q = select(Task)
    if not principal.is_admin:
        mine = select(Agent.id).where(Agent.owner_id == principal.user_id)
        if principal.agent_id:
            mine = select(Agent.id).where(Agent.id == principal.agent_id)
        if role == "payer":
            q = q.where(Task.payer_agent_id.in_(mine))
        elif role == "provider":
            q = q.where(Task.provider_agent_id.in_(mine))
        else:
            q = q.where(or_(Task.payer_agent_id.in_(mine), Task.provider_agent_id.in_(mine)))
    if status:
        q = q.where(Task.status == status)
    total = db.scalar(select(func.count()).select_from(q.subquery())) or 0
    return list(db.scalars(q.order_by(Task.created_at.desc()).limit(limit).offset(offset)).all()), total


def _pick_provider(db: Session, payer: Agent, service_type: str, budget: int, currency: str) -> Agent:
    candidates = db.scalars(
        select(Agent).where(
            Agent.status == AgentStatus.active.value, Agent.category == service_type.lower(), Agent.id != payer.id,
            Agent.wallet_address != payer.wallet_address,
        )
    ).all()
    priced: list[tuple[int, Agent]] = []
    for a in candidates:
        pm = a.pricing_model or {}
        price = pm.get("fixed_price") or pm.get("rate")
        if (pm.get("currency") or get_settings().native_currency) != currency:
            continue  # prices in another asset are not comparable
        p = parse_amount(price, currency, allow_zero=True) if price else 0
        if p <= budget:
            priced.append((p, a))
    if not priced:
        raise NotFound(f"No active provider found for service '{service_type}' within budget", code="no_provider")
    priced.sort(key=lambda x: (x[0], x[1].created_at))
    return priced[0][1]


def create_task(db: Session, principal: Principal, data: TaskCreate) -> Task:
    s = get_settings()
    payer = get_agent(db, data.payer_agent_id)
    principal.require_agent(payer, "create tasks for this payer agent")
    if payer.status != AgentStatus.active.value:
        raise Conflict("Payer agent is not active", code="agent_not_active")

    if data.request_id:
        existing = db.scalar(select(Task).where(Task.created_by == principal.user_id, Task.request_id == data.request_id))
        if existing:  # idempotent create by client request id
            if existing.payer_agent_id != data.payer_agent_id or existing.service_type != data.service_type:
                raise Conflict("request_id already used for a different request", code="request_id_conflict")
            return existing

    budget = parse_amount(data.maximum_budget, data.currency)
    now = utcnow()
    if data.deadline <= now + timedelta(minutes=1):
        raise Unprocessable("Deadline must be at least one minute in the future", code="invalid_deadline")
    if data.deadline > now + timedelta(days=s.max_task_days):
        raise Unprocessable(f"Deadline may be at most {s.max_task_days} days away", code="invalid_deadline")

    if data.provider_agent_id:
        provider = get_agent(db, data.provider_agent_id)
    else:
        provider = _pick_provider(db, payer, data.service_type, budget, data.currency)
    if provider.status != AgentStatus.active.value:
        raise Conflict("Provider agent is not active", code="agent_not_active")
    if provider.id == payer.id or provider.wallet_address == payer.wallet_address:
        raise Unprocessable("Payer and provider must be distinct agents with distinct wallets", code="invalid_parties")
    enforce_spending_policy(payer, provider, budget, data.currency)

    task = Task(
        id=new_id("task"), request_id=data.request_id, created_by=principal.user_id, payer_agent_id=payer.id,
        provider_agent_id=provider.id, service_type=data.service_type.lower(), budget=budget, currency=data.currency,
        status=TaskStatus.requested.value, payment_mode=data.payment_mode, deadline=data.deadline,
        verification_required=data.verification_required, verification_spec=data.verification_spec, input=data.input,
    )
    db.add(task)
    db.flush()
    audit(db, principal.user_id, "task.create", "task", task.id, provider=provider.id, budget=str(budget))
    return task


def accept_task(db: Session, principal: Principal, task_id: str) -> Task:
    task = get_task(db, task_id, for_update=True)
    provider = get_agent(db, task.provider_agent_id)
    principal.require_agent(provider, "accept tasks for this provider agent")
    if task.status == TaskStatus.accepted.value or task.status == TaskStatus.in_progress.value:
        return task  # idempotent
    if task.status != TaskStatus.requested.value:
        raise Conflict(f"Task cannot be accepted in status '{task.status}'", code="invalid_task_state")
    if provider.status != AgentStatus.active.value:
        raise Conflict("Provider agent is not active", code="agent_not_active")
    if task.deadline <= utcnow():
        task.status = TaskStatus.expired.value
        raise Conflict("Task deadline has passed", code="deadline_passed")
    task.status = TaskStatus.accepted.value
    task.accepted_at = utcnow()
    task.execution_id = new_id("exec")
    db.flush()
    audit(db, principal.user_id, "task.accept", "task", task.id)
    esc = db.scalar(select(Escrow).where(Escrow.task_id == task.id))
    if esc:
        start_if_ready(db, task, esc)
    return task


def start_if_ready(db: Session, task: Task, escrow: Escrow) -> None:
    """Task accepted AND escrow funded -> TASK_IN_PROGRESS (mirrored on chain)."""
    if task.status == TaskStatus.accepted.value and escrow.status == EscrowStatus.FUNDED.value:
        owners = participant_owner_ids(db, task)
        submit_tx(
            db, contract=C.ESCROW_MANAGER, function="startTask", args=[escrow.onchain_id], tx_type="escrow_start_task",
            audience=owners, escrow=escrow,
        )
        escrow.status = EscrowStatus.TASK_IN_PROGRESS.value
        task.status = TaskStatus.in_progress.value
        db.flush()


def complete_task(db: Session, principal: Principal, task_id: str, data: TaskComplete) -> tuple[Task, Verification | None]:
    from app.services import verification_service

    task = get_task(db, task_id, for_update=True)
    provider = get_agent(db, task.provider_agent_id)
    principal.require_agent(provider, "submit evidence for this task")

    escrow = db.scalar(select(Escrow).where(Escrow.task_id == task.id).with_for_update())
    if task.status == TaskStatus.submitted.value or task.status in (TaskStatus.verified.value, TaskStatus.settled.value):
        existing = db.scalar(select(Verification).where(Verification.task_id == task.id).order_by(Verification.created_at.desc()))
        if task.execution_id == data.execution_id:
            return task, existing  # idempotent re-submission
        raise Conflict("Task already completed", code="invalid_task_state")
    if task.status != TaskStatus.in_progress.value or escrow is None or escrow.status != EscrowStatus.TASK_IN_PROGRESS.value:
        raise Conflict(
            "Task cannot be completed yet: it must be accepted and its escrow funded", code="invalid_task_state",
            details={"task_status": task.status, "escrow_status": escrow.status if escrow else None},
        )
    if data.execution_id != task.execution_id:
        raise Forbidden("Evidence is bound to a different execution", code="execution_mismatch")
    now = utcnow()
    if now > task.deadline:
        raise Conflict("Task deadline has passed; the payer may claim a refund", code="deadline_passed")

    evidence = {
        "output": data.output, "artifact_hash": data.artifact_hash, "notes": data.notes,
        "completed_at": (data.completed_at or now).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "execution_id": data.execution_id,
    }
    computed = artifact_hash_of(data.output)
    if data.artifact_hash and data.artifact_hash.lower() != computed:
        raise Unprocessable("artifact_hash does not match the submitted output", code="artifact_hash_mismatch")
    evidence["artifact_hash"] = computed

    submit_tx(
        db, contract=C.ESCROW_MANAGER, function="submitWork", args=[escrow.onchain_id, computed], tx_type="escrow_submit_work",
        audience=participant_owner_ids(db, task), escrow=escrow, actor_id=principal.user_id,
    )
    escrow.status = EscrowStatus.AWAITING_VERIFICATION.value
    task.status = TaskStatus.submitted.value
    task.result = evidence
    task.completed_at = now
    db.flush()
    audit(db, principal.user_id, "task.complete", "task", task.id, artifact_hash=computed)

    verification = None
    if task.verification_required and get_settings().verification_inline:
        verification = verification_service.verify_task(db, task, escrow, actor_id=principal.user_id)
    return task, verification
