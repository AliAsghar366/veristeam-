from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.blockchain import contracts as C
from app.blockchain.client import ChainRevert, get_chain_client
from app.core.errors import Conflict, Forbidden, NotFound
from app.core.permissions import Principal
from app.models.entities import Agent, Escrow, Task, Verification
from app.models.enums import (
    WS_VERIFICATION_COMPLETED, EscrowStatus, TaskStatus, VerificationMethod, VerificationStatus,
)
from app.services import settlement_service
from app.services.audit_service import audit
from app.services.chain_service import submit_tx
from app.utils.ids import new_id, to_bytes32_hex, utcnow
from app.verification.engine import evidence_reference, verify
from app.websocket.manager import queue_event

_CHAIN_STATUS = {VerificationStatus.verified.value: 2, VerificationStatus.rejected.value: 3, VerificationStatus.expired.value: 4}


def get_verification(db: Session, vid: str) -> Verification:
    v = db.get(Verification, vid)
    if not v:
        raise NotFound("Verification not found", code="verification_not_found")
    return v


def _owners(db: Session, task: Task) -> list[str]:
    from app.services.task_service import participant_owner_ids

    return participant_owner_ids(db, task)


def _artifact_used_elsewhere(db: Session, task_id: str):
    def check(h: str) -> bool:
        return db.scalar(
            select(Verification.id).where(
                Verification.artifact_hash == h, Verification.task_id != task_id,
                Verification.status.in_([VerificationStatus.verified.value, VerificationStatus.pending.value]),
            )
        ) is not None

    return check


def verify_task(db: Session, task: Task, escrow: Escrow, *, actor_id: str | None) -> Verification:
    """Run deterministic verification for a submitted task and drive the escrow forward accordingly."""
    existing = db.scalar(
        select(Verification).where(Verification.task_id == task.id, Verification.execution_id == task.execution_id)
    )
    if existing and existing.status != VerificationStatus.pending.value:
        return existing  # idempotent
    if escrow.status != EscrowStatus.AWAITING_VERIFICATION.value or not task.result:
        raise Conflict("Task has no submitted evidence awaiting verification", code="invalid_task_state")

    evidence = task.result
    ver = existing or Verification(
        id=new_id("ver"), task_id=task.id, execution_id=task.execution_id,
        method=VerificationMethod.deterministic.value, status=VerificationStatus.pending.value,
        artifact_hash=evidence.get("artifact_hash"),
    )
    if not existing:
        db.add(ver)
        try:
            db.flush()
        except IntegrityError:
            db.rollback()
            raise Conflict("Verification already in progress", code="verification_conflict") from None

    outcome = verify(
        task_id=task.id, expected_execution_id=task.execution_id, spec=task.verification_spec or {}, evidence=evidence,
        accepted_at=task.accepted_at, deadline=task.deadline, now=utcnow(),
        artifact_used_elsewhere=_artifact_used_elsewhere(db, task.id),
    )
    status = (
        VerificationStatus.verified if outcome.passed
        else VerificationStatus.expired if outcome.expired
        else VerificationStatus.rejected
    )
    return _record(db, task, escrow, ver, status, outcome.as_dict(), actor_id)


def _record(
    db: Session, task: Task, escrow: Escrow, ver: Verification, status: VerificationStatus, result: dict, actor_id: str | None
) -> Verification:
    ver.evidence_reference = evidence_reference(task.id, ver.execution_id, ver.artifact_hash or "")
    audience = _owners(db, task)
    zero = "0x" + "00" * 32

    # 1. proof registry (replay guard on-chain). A replayed proof can never verify.
    def record(artifact: str):
        return submit_tx(
            db, contract=C.VERIFICATION_REGISTRY, function="recordVerification",
            args=[to_bytes32_hex(ver.id), to_bytes32_hex(task.id), to_bytes32_hex(ver.execution_id), artifact, _CHAIN_STATUS[status.value]],
            tx_type="verification_record", audience=audience, escrow=escrow, resource_type="verification",
            resource_id=ver.id, actor_id=actor_id,
        )

    try:
        record(ver.artifact_hash or zero)
    except Conflict as exc:
        if status == VerificationStatus.verified:
            status = VerificationStatus.rejected
            result = {**result, "passed": False, "checks": result["checks"] + [{"name": "onchain_proof_unique", "passed": False, "detail": exc.message}]}
        ver.evidence_reference = None  # the proof is not bound on-chain for this task
        record(zero)  # still log the (negative) outcome without binding the replayed artifact

    ok = status == VerificationStatus.verified
    # 2. escrow transition on-chain, then mirror in DB
    submit_tx(
        db, contract=C.ESCROW_MANAGER, function="recordVerification", args=[escrow.onchain_id, ok],
        tx_type="escrow_record_verification", audience=audience, escrow=escrow, actor_id=actor_id,
    )
    ver.status = status.value
    ver.result = result
    ver.verified_at = utcnow()
    if ok:
        escrow.status = EscrowStatus.VERIFIED.value
        task.status = TaskStatus.verified.value
    else:
        escrow.status = EscrowStatus.REJECTED.value
        escrow.rejected_at = utcnow()
        task.status = TaskStatus.rejected.value
    db.flush()
    audit(db, actor_id, "verification.complete", "verification", ver.id, status=ver.status, task=task.id)
    queue_event(
        db, WS_VERIFICATION_COMPLETED, ver.id, ver.status, audience,
        {"task_id": task.id, "escrow_id": escrow.id, "escrow_status": escrow.status, "method": ver.method},
    )
    if ok:
        settlement_service.on_verified(db, task, escrow, actor_id=actor_id)
    return ver


def approve_by_payer(db: Session, principal: Principal, task: Task, escrow: Escrow) -> Verification:
    """Tasks created with verification_required=false are accepted by the payer's explicit approval."""
    from app.services.agent_service import get_agent

    payer = get_agent(db, task.payer_agent_id)
    principal.require_agent(payer, "approve this task")
    if escrow.status != EscrowStatus.AWAITING_VERIFICATION.value:
        raise Conflict(f"Escrow is {escrow.status}; nothing to approve", code="invalid_escrow_state")
    ver = db.scalar(select(Verification).where(Verification.task_id == task.id, Verification.execution_id == task.execution_id))
    if ver and ver.status != VerificationStatus.pending.value:
        return ver
    ver = ver or Verification(
        id=new_id("ver"), task_id=task.id, execution_id=task.execution_id,
        method=VerificationMethod.payer_approval.value, artifact_hash=(task.result or {}).get("artifact_hash"),
    )
    db.add(ver)
    db.flush()
    return _record(db, task, escrow, ver, VerificationStatus.verified, {"passed": True, "checks": [{"name": "payer_approval", "passed": True, "detail": principal.user_id}]}, principal.user_id)


def create_verification(db: Session, principal: Principal, task_id: str) -> Verification:
    from app.services.task_service import get_task

    task = get_task(db, task_id, for_update=True)
    escrow = db.scalar(select(Escrow).where(Escrow.task_id == task.id).with_for_update())
    if escrow is None:
        raise Conflict("Task has no escrow", code="invalid_task_state")
    from app.services.agent_service import get_agent

    payer = get_agent(db, task.payer_agent_id)
    provider = get_agent(db, task.provider_agent_id)
    if not (principal.acts_for(payer) or principal.acts_for(provider)):
        raise Forbidden("Only task participants may request verification")
    if not task.verification_required:
        return approve_by_payer(db, principal, task, escrow)
    return verify_task(db, task, escrow, actor_id=principal.user_id)
