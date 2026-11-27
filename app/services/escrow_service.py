from __future__ import annotations

from datetime import timedelta

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.blockchain import contracts as C
from app.blockchain.client import get_chain_client
from app.core.config import get_settings
from app.core.errors import Conflict, Forbidden, NotFound, Unprocessable
from app.core.permissions import Principal
from app.models.entities import Agent, Escrow, Task, Transaction
from app.models.enums import (
    WS_ESCROW_CREATED, EscrowStatus, PaymentMode, TaskStatus, TxStatus,
)
from app.schemas.escrow import EscrowCreate, TransactionRequest
from app.services import settlement_service, verification_service
from app.services.agent_service import get_agent
from app.services.audit_service import audit
from app.services.chain_service import submit_tx
from app.services.policy import enforce_spending_policy
from app.services.task_service import get_task, participant_owner_ids, start_if_ready
from app.utils.ids import new_id, to_bytes32_hex, utcnow
from app.utils.money import parse_amount
from app.websocket.manager import queue_event


ZERO_ADDRESS = "0x0000000000000000000000000000000000000000"


def token_address_for(currency: str) -> str | None:
    """None for the chain's native coin; the configured ERC-20 contract address otherwise."""
    s = get_settings()
    if currency == s.native_currency:
        return None
    from eth_utils import to_checksum_address

    return to_checksum_address(s.erc20_tokens[currency]["address"])


def get_escrow(db: Session, escrow_id: str, *, for_update: bool = False) -> Escrow:
    q = select(Escrow).where(Escrow.id == escrow_id)
    if for_update:
        q = q.with_for_update()
    e = db.scalar(q)
    if not e:
        raise NotFound("Escrow not found", code="escrow_not_found")
    return e


def escrow_owner_ids(db: Session, escrow: Escrow) -> list[str]:
    return participant_owner_ids(db, get_task(db, escrow.task_id))


def visible_escrow(db: Session, principal: Principal, escrow_id: str, *, for_update: bool = False) -> Escrow:
    e = get_escrow(db, escrow_id, for_update=for_update)
    if principal.is_admin:
        return e
    t = get_task(db, e.task_id)
    owners = participant_owner_ids(db, t)
    if principal.user_id not in owners or (principal.agent_id and principal.agent_id not in (t.payer_agent_id, t.provider_agent_id)):
        raise NotFound("Escrow not found", code="escrow_not_found")
    return e


def list_escrows(db: Session, principal: Principal, *, status: str | None, limit: int, offset: int):
    q = select(Escrow).join(Task, Task.id == Escrow.task_id)
    if not principal.is_admin:
        mine = select(Agent.id).where(Agent.owner_id == principal.user_id)
        if principal.agent_id:
            mine = select(Agent.id).where(Agent.id == principal.agent_id)
        q = q.where(or_(Task.payer_agent_id.in_(mine), Task.provider_agent_id.in_(mine)))
    if status:
        q = q.where(Escrow.status == status)
    total = db.scalar(select(func.count()).select_from(q.subquery())) or 0
    return list(db.scalars(q.order_by(Escrow.created_at.desc()).limit(limit).offset(offset)).all()), total


def create_escrow(db: Session, principal: Principal, data: EscrowCreate) -> Escrow:
    task = get_task(db, data.task_id, for_update=True)
    payer = get_agent(db, task.payer_agent_id)
    provider = get_agent(db, task.provider_agent_id)
    principal.require_agent(payer, "create an escrow for this task")

    if db.scalar(select(Escrow).where(Escrow.task_id == task.id)):
        raise Conflict("An escrow already exists for this task", code="escrow_exists")
    if task.status != TaskStatus.accepted.value:
        raise Conflict(f"Escrow can only be created once the provider accepted the task (task is '{task.status}')", code="invalid_task_state")
    if task.deadline <= utcnow() + timedelta(seconds=30):
        raise Conflict("Task deadline is too close or already passed", code="deadline_passed")

    amount = parse_amount(data.deposit_amount, task.currency) if data.deposit_amount else task.budget
    if amount > task.budget:
        raise Unprocessable("Deposit exceeds the task's maximum budget", code="over_budget")
    enforce_spending_policy(payer, provider, amount, task.currency)

    client = get_chain_client()
    token = token_address_for(task.currency)
    esc = Escrow(
        id=new_id("esc"), task_id=task.id, contract_address=client.contract_address(C.ESCROW_MANAGER), chain_id=client.chain_id,
        payer_wallet=payer.wallet_address, provider_wallet=provider.wallet_address, currency=task.currency, token_address=token,
        deposit_amount=amount, payment_mode=task.payment_mode, deadline=task.deadline, status=EscrowStatus.CREATED.value,
    )
    esc.onchain_id = to_bytes32_hex(esc.id)
    db.add(esc)
    db.flush()
    submit_tx(
        db, contract=C.ESCROW_MANAGER, function="createEscrow",
        args=[esc.onchain_id, to_bytes32_hex(task.id), payer.wallet_address, provider.wallet_address, token or ZERO_ADDRESS, amount, int(task.deadline.timestamp()), task.payment_mode == PaymentMode.stream.value],
        tx_type="escrow_create", audience=[payer.owner_id, provider.owner_id], escrow=esc, amount=amount, actor_id=principal.user_id,
    )
    audit(db, principal.user_id, "escrow.create", "escrow", esc.id, task=task.id, amount=str(amount))
    queue_event(
        db, WS_ESCROW_CREATED, esc.id, esc.status, [payer.owner_id, provider.owner_id],
        {"task_id": task.id, "deposit_amount_base_units": str(amount), "payment_mode": esc.payment_mode},
    )
    return esc


def fund_escrow(db: Session, principal: Principal, escrow_id: str, tx_hash: str | None):
    """Funding must be signed by the payer's own wallet. Returns (escrow, transaction|None, fund request|None, approval request|None)."""
    esc = get_escrow(db, escrow_id, for_update=True)
    task = get_task(db, esc.task_id)
    payer = get_agent(db, task.payer_agent_id)
    principal.require_agent(payer, "fund this escrow")

    if esc.status != EscrowStatus.CREATED.value:
        return esc, None, None, None  # already funded (idempotent)
    if esc.deadline <= utcnow():
        raise Conflict("Escrow deadline has passed", code="deadline_passed")

    request = TransactionRequest(
        to=esc.contract_address,
        data=C.encode_call(C.ESCROW_MANAGER, "fund", [esc.onchain_id]),
        value="0" if esc.token_address else str(esc.deposit_amount),
        chain_id=esc.chain_id,
    )
    approval = None
    if esc.token_address:  # ERC-20: the payer must approve the escrow contract before the deposit can be pulled
        allowance = get_chain_client().token_allowance(esc.token_address, esc.payer_wallet, esc.contract_address)
        if allowance < esc.deposit_amount:
            approval = TransactionRequest(to=esc.token_address, data=C.encode_erc20_approve(esc.contract_address, esc.deposit_amount), value="0", chain_id=esc.chain_id)
    owners = participant_owner_ids(db, task)

    if tx_hash:  # wallet already sent the transaction; track it until the Funded event confirms
        dup = db.scalar(select(Transaction).where(Transaction.transaction_hash == tx_hash.lower()))
        if dup:
            return esc, dup, request, approval
        tx = Transaction(
            id=new_id("tx"), escrow_id=esc.id, resource_type="escrow", resource_id=esc.id, transaction_hash=tx_hash.lower(),
            chain_id=esc.chain_id, transaction_type="escrow_fund", amount=esc.deposit_amount, status=TxStatus.pending.value,
            audience=sorted(set(owners)),
        )
        db.add(tx)
        db.flush()
        audit(db, principal.user_id, "escrow.fund_submitted", "escrow", esc.id, tx_hash=tx_hash)
        return esc, tx, request, approval

    if getattr(get_chain_client(), "simulates_wallets", False):
        # Dev convenience: the simulated chain lets us act as the payer's wallet.
        if approval:
            submit_tx(db, contract="ERC20", function="approve", args=[esc.token_address, esc.contract_address, esc.deposit_amount], sender=esc.payer_wallet,
                      tx_type="erc20_approve", audience=owners, escrow=esc, actor_id=principal.user_id)
        tx = submit_tx(
            db, contract=C.ESCROW_MANAGER, function="fund", args=[esc.onchain_id], value=0 if esc.token_address else esc.deposit_amount,
            sender=esc.payer_wallet, tx_type="escrow_fund", audience=owners, escrow=esc, amount=esc.deposit_amount,
            actor_id=principal.user_id,
        )
        audit(db, principal.user_id, "escrow.fund_submitted", "escrow", esc.id, simulated=True)
        return esc, tx, request, None
    return esc, None, request, approval


def release_escrow(db: Session, principal: Principal, escrow_id: str) -> tuple[Escrow, Transaction | None]:
    esc = get_escrow(db, escrow_id, for_update=True)
    task = get_task(db, esc.task_id, for_update=True)
    payer, provider = get_agent(db, task.payer_agent_id), get_agent(db, task.provider_agent_id)
    if not (principal.acts_for(payer) or principal.acts_for(provider)):
        raise Forbidden("Only escrow participants may request release")

    if esc.status == EscrowStatus.RELEASED.value:
        return esc, None
    tx = None
    if esc.status == EscrowStatus.AWAITING_VERIFICATION.value and not task.verification_required:
        # payer's explicit approval stands in for automatic verification
        verification_service.approve_by_payer(db, principal, task, esc)
        tx = db.scalar(select(Transaction).where(Transaction.escrow_id == esc.id, Transaction.transaction_type == "escrow_release").order_by(Transaction.created_at.desc()))
    elif esc.status == EscrowStatus.SETTLEMENT_AUTHORIZED.value:
        tx = settlement_service.release(db, task, esc, actor_id=principal.user_id)
    else:
        raise Conflict(
            f"Release is not allowed while the escrow is {esc.status}: payment is only released after verification authorizes settlement",
            code="invalid_escrow_state",
        )
    return esc, tx


def refund_escrow(db: Session, principal: Principal, escrow_id: str) -> tuple[Escrow, Transaction]:
    esc = get_escrow(db, escrow_id, for_update=True)
    task = get_task(db, esc.task_id, for_update=True)
    payer = get_agent(db, task.payer_agent_id)
    principal.require_agent(payer, "request a refund for this escrow")

    if esc.status == EscrowStatus.REFUNDED.value:
        raise Conflict("Escrow already refunded", code="already_refunded")
    chain_now = get_chain_client().now()
    if esc.status == EscrowStatus.REJECTED.value:
        window = get_settings().dispute_window_seconds
        if esc.rejected_at and chain_now < int(esc.rejected_at.timestamp()) + window:
            raise Conflict("The provider's dispute window is still open", code="dispute_window_open")
    elif esc.status in (EscrowStatus.FUNDED.value, EscrowStatus.TASK_IN_PROGRESS.value, EscrowStatus.AWAITING_VERIFICATION.value):
        if chain_now <= int(esc.deadline.timestamp()):
            raise Conflict("Refund is only available after the task deadline", code="deadline_not_passed")
    else:
        raise Conflict(f"Refund is not allowed while the escrow is {esc.status}", code="invalid_escrow_state")

    tx = submit_tx(
        db, contract=C.ESCROW_MANAGER, function="refund", args=[esc.onchain_id], tx_type="escrow_refund",
        audience=participant_owner_ids(db, task), escrow=esc,
        amount=esc.deposit_amount - esc.released_amount - esc.refunded_amount, actor_id=principal.user_id,
    )
    audit(db, principal.user_id, "escrow.refund_submitted", "escrow", esc.id, tx=tx.id)
    return esc, tx


def cancel_escrow(db: Session, principal: Principal, escrow_id: str) -> Escrow:
    """Cancel an escrow that was never funded. Nothing is held on-chain, so no funds move."""
    esc = get_escrow(db, escrow_id, for_update=True)
    task = get_task(db, esc.task_id, for_update=True)
    payer = get_agent(db, task.payer_agent_id)
    principal.require_agent(payer, "cancel this escrow")
    if esc.status == EscrowStatus.CANCELLED.value:
        return esc
    if esc.status != EscrowStatus.CREATED.value:
        raise Conflict(f"Only unfunded escrows can be cancelled (escrow is {esc.status}); use refund or dispute instead", code="invalid_escrow_state")
    if db.scalar(select(Transaction.id).where(Transaction.escrow_id == esc.id, Transaction.transaction_type == "escrow_fund", Transaction.status.in_([TxStatus.submitted.value, TxStatus.pending.value]))):
        raise Conflict("A funding transaction is pending; wait for it to confirm or fail", code="funding_pending")
    submit_tx(
        db, contract=C.ESCROW_MANAGER, function="cancel", args=[esc.onchain_id], tx_type="escrow_cancel",
        audience=participant_owner_ids(db, task), escrow=esc, actor_id=principal.user_id,
    )
    esc.status = EscrowStatus.CANCELLED.value
    task.status = TaskStatus.cancelled.value
    db.flush()
    audit(db, principal.user_id, "escrow.cancel", "escrow", esc.id)
    return esc
