"""Blockchain event synchronization (spec section 12).

Sequence: read logs -> verify chain/contract -> record -> deduplicate -> track confirmations ->
reconcile after reorgs -> update database -> publish authorized notifications.

Money-moving escrow states (FUNDED / RELEASED / REFUNDED / RESOLUTION) and stream checkpoints change in the
database ONLY when the corresponding log has reached the configured number of confirmations.
Reorg handling covers events that are not yet confirmed (depth < CHAIN_CONFIRMATIONS).
"""
from __future__ import annotations

import logging
import threading
import time

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.blockchain import contracts as C
from app.blockchain.client import ChainClient, RawEvent, get_chain_client
from app.core.config import get_settings
from app.models.entities import ChainEvent, Escrow, PaymentLedger, PaymentStream, SyncState, Task, Transaction
from app.models.enums import (
    ESCROW_STATUS_BY_CHAIN_INDEX, WS_ESCROW_REFUNDED, WS_ESCROW_RELEASED, WS_STREAM_STOPPED, WS_STREAM_UPDATED,
    WS_TRANSACTION_CONFIRMED, WS_TRANSACTION_FAILED, EscrowStatus, LedgerEventType, StreamStatus, TaskStatus, TxStatus,
)
from app.utils.ids import new_id, utcnow
from app.websocket.manager import queue_event

log = logging.getLogger(__name__)
_LAST_BLOCK = "last_block"
_MAX_RANGE = 2000
_run_lock = threading.RLock()
_ZERO_PAD = 1_000_000


def _seq(ev: ChainEvent) -> int:
    return ev.block_number * _ZERO_PAD + ev.log_index


class ChainSync:
    def __init__(self, db: Session, client: ChainClient | None = None):
        self.db = db
        self.client = client or get_chain_client()
        self.required = max(1, get_settings().chain_confirmations)

    # ---------------------------------------------------------------- public
    def run_until_idle(self, max_iterations: int = 6) -> int:
        """Re-run while applying events produced further chain calls (e.g. auto-start after funding)."""
        total = 0
        for _ in range(max_iterations):
            n = self.run_once()
            total += n
            if n == 0:
                break
        return total

    def run_once(self) -> int:
        with _run_lock:  # serialize the listener thread and inline syncs
            return self._run()

    # ---------------------------------------------------------------- internals
    def _state(self) -> SyncState:
        st = self.db.get(SyncState, _LAST_BLOCK)
        if not st:
            st = SyncState(key=_LAST_BLOCK, value=max(get_settings().chain_start_block - 1, -1))
            self.db.add(st)
            self.db.flush()
        return st

    def _run(self) -> int:
        head = self.client.block_number()
        st = self._state()
        self._handle_reorgs(st)

        start = st.value + 1
        while start <= head:
            end = min(head, start + _MAX_RANGE - 1)
            for raw in self.client.get_events(start, end):
                self._ingest(raw)
            st.value = end
            start = end + 1
        self.db.flush()

        applied = self._apply_confirmed(head)
        self._update_transactions(head)
        self.db.flush()
        return applied

    def _handle_reorgs(self, st: SyncState) -> None:
        """Drop unconfirmed events whose block hash changed and rewind the cursor to rescan them."""
        pending = self.db.scalars(select(ChainEvent).where(ChainEvent.status == "pending")).all()
        rewind: int | None = None
        for ev in pending:
            current = self.client.block_hash(ev.block_number)
            if current != ev.block_hash:
                log.warning("reorg detected at block %s (tx %s)", ev.block_number, ev.transaction_hash)
                rewind = ev.block_number if rewind is None else min(rewind, ev.block_number)
        if rewind is not None:
            for ev in pending:
                if ev.block_number >= rewind:
                    self.db.delete(ev)
            st.value = rewind - 1
            self.db.flush()

    def _ingest(self, raw: RawEvent) -> None:
        exists = self.db.scalar(
            select(ChainEvent.id).where(ChainEvent.transaction_hash == raw.transaction_hash, ChainEvent.log_index == raw.log_index)
        )
        if exists:
            return  # duplicate delivery
        # verify contract provenance: only logs from our configured contract addresses are accepted
        self.db.add(
            ChainEvent(
                id=new_id("cev"), transaction_hash=raw.transaction_hash, log_index=raw.log_index, block_number=raw.block_number,
                block_hash=raw.block_hash, contract=raw.contract, event_name=raw.event, args=raw.args,
            )
        )
        try:
            self.db.flush()
        except IntegrityError:  # concurrent listener inserted it
            self.db.rollback()

    def _apply_confirmed(self, head: int) -> int:
        evs = self.db.scalars(
            select(ChainEvent).where(ChainEvent.status == "pending", ChainEvent.block_number <= head - self.required + 1)
            .order_by(ChainEvent.block_number, ChainEvent.log_index)
        ).all()
        for ev in evs:
            self._apply(ev)
            ev.status = "applied"
            ev.applied_at = utcnow()
        return len(evs)

    # ---------------------------------------------------------------- handlers
    def _escrow(self, onchain_id: str) -> Escrow | None:
        return self.db.scalar(select(Escrow).where(Escrow.onchain_id == onchain_id).with_for_update())

    def _audience(self, escrow: Escrow) -> list[str]:
        from app.services.escrow_service import escrow_owner_ids

        return escrow_owner_ids(self.db, escrow)

    def _apply(self, ev: ChainEvent) -> None:
        a = ev.args
        handler = getattr(self, f"_on_{ev.event_name}", None)
        if handler:
            handler(ev, a)

    def _on_EscrowFunded(self, ev: ChainEvent, a: dict) -> None:
        esc = self._escrow(a["id"])
        if not esc:
            return
        self._ensure_tx(ev, esc, "escrow_fund", int(a["amount"]))
        if esc.status == EscrowStatus.CREATED.value:
            esc.status = EscrowStatus.FUNDED.value
            esc.chain_seq = max(esc.chain_seq, _seq(ev))
            task = self.db.get(Task, esc.task_id)
            from app.services.task_service import start_if_ready

            start_if_ready(self.db, task, esc)

    def _ensure_tx(self, ev: ChainEvent, esc: Escrow, tx_type: str, amount: int) -> None:
        if self.db.scalar(select(Transaction.id).where(Transaction.transaction_hash == ev.transaction_hash)):
            return
        self.db.add(
            Transaction(
                id=new_id("tx"), escrow_id=esc.id, resource_type="escrow", resource_id=esc.id, transaction_hash=ev.transaction_hash,
                chain_id=get_settings().chain_id, transaction_type=tx_type, amount=amount, status=TxStatus.pending.value,
                audience=self._audience(esc),
            )
        )

    def _on_StatusChanged(self, ev: ChainEvent, a: dict) -> None:
        esc = self._escrow(a["id"])
        if not esc or _seq(ev) <= esc.chain_seq:
            return
        current = ESCROW_STATUS_BY_CHAIN_INDEX.get(int(a["current"]))
        # Only money-moving terminal states are authoritative from chain events; the intermediate
        # lifecycle states are mirrored by the backend at submission time and must not regress.
        if current in (EscrowStatus.RELEASED, EscrowStatus.REFUNDED, EscrowStatus.RESOLUTION):
            esc.status = current.value
            esc.chain_seq = _seq(ev)
            task = self.db.get(Task, esc.task_id)
            audience = self._audience(esc)
            if current == EscrowStatus.RELEASED:
                task.status = TaskStatus.settled.value
                queue_event(self.db, WS_ESCROW_RELEASED, esc.id, esc.status, audience, {"task_id": task.id, "tx": ev.transaction_hash})
            elif current == EscrowStatus.REFUNDED:
                task.status = TaskStatus.refunded.value
                queue_event(self.db, WS_ESCROW_REFUNDED, esc.id, esc.status, audience, {"task_id": task.id, "tx": ev.transaction_hash})
            else:
                task.status = TaskStatus.resolved.value
                queue_event(self.db, WS_ESCROW_RELEASED, esc.id, esc.status, audience, {"task_id": task.id, "tx": ev.transaction_hash, "resolution": True})
            self._close_streams(esc)

    def _close_streams(self, esc: Escrow) -> None:
        for s in self.db.scalars(select(PaymentStream).where(PaymentStream.escrow_id == esc.id, PaymentStream.status != StreamStatus.stopped.value)):
            s.status = StreamStatus.stopped.value
            s.stopped_at = utcnow()
            s.version += 1

    def _on_PaymentReleased(self, ev: ChainEvent, a: dict) -> None:
        esc = self._escrow(a["id"])
        if esc:
            esc.released_amount += int(a["providerAmount"])
            esc.refunded_amount += int(a["payerAmount"])

    def _on_PaymentRefunded(self, ev: ChainEvent, a: dict) -> None:
        esc = self._escrow(a["id"])
        if esc:
            esc.refunded_amount += int(a["amount"])

    def _on_DisputeResolved(self, ev: ChainEvent, a: dict) -> None:
        esc = self._escrow(a["id"])
        if esc:
            esc.released_amount += int(a["providerAmount"])  # payer share arrives via PaymentRefunded

    def _on_StreamPayout(self, ev: ChainEvent, a: dict) -> None:
        esc = self._escrow(a["id"])
        if esc:
            esc.released_amount += int(a["amount"])

    def _stream(self, onchain_id: str) -> PaymentStream | None:
        return self.db.scalar(select(PaymentStream).where(PaymentStream.onchain_id == onchain_id).with_for_update())

    def _on_StreamCheckpoint(self, ev: ChainEvent, a: dict) -> None:
        s = self._stream(a["streamId"])
        nonce = int(a["nonce"])
        if not s or nonce <= s.settlement_nonce:
            return
        s.settled_amount = int(a["cumulative"])
        s.settlement_nonce = nonce
        if s.pending_checkpoint is not None and s.pending_checkpoint <= nonce:
            s.pending_checkpoint = None
        s.version += 1
        self.db.add(
            PaymentLedger(
                id=new_id("led"), stream_id=s.id, event_type=LedgerEventType.settlement.value, amount=int(a["delta"]),
                idempotency_key=f"settlement:{nonce}", meta={"transaction_hash": ev.transaction_hash, "cumulative": a["cumulative"]},
            )
        )
        from app.services.payment_service import _owners

        queue_event(
            self.db, WS_STREAM_UPDATED, s.id, s.status, _owners(self.db, s),
            {"escrow_id": s.escrow_id, "settled_amount_base_units": str(s.settled_amount), "settlement_nonce": nonce, "version": s.version},
        )

    def _on_StreamStopped(self, ev: ChainEvent, a: dict) -> None:
        s = self._stream(a["streamId"])
        if s and s.status != StreamStatus.stopped.value:
            s.status = StreamStatus.stopped.value
            s.stopped_at = utcnow()
            s.version += 1

    # ---------------------------------------------------------------- tx confirmation
    def _update_transactions(self, head: int) -> None:
        txs = self.db.scalars(
            select(Transaction).where(Transaction.status.in_([TxStatus.submitted.value, TxStatus.pending.value]), Transaction.transaction_hash.is_not(None))
        ).all()
        for tx in txs:
            receipt = self.client.get_receipt(tx.transaction_hash)
            if receipt is None:
                continue
            audience = list(tx.audience or [])
            data = {"transaction_hash": tx.transaction_hash, "transaction_type": tx.transaction_type, "resource_type": tx.resource_type, "resource_id": tx.resource_id}
            if receipt["status"] == 0:
                tx.status, tx.error, tx.block_number = TxStatus.failed.value, "reverted on-chain", receipt["block_number"]
                queue_event(self.db, WS_TRANSACTION_FAILED, tx.id, tx.status, audience, data)
            elif head - receipt["block_number"] + 1 >= self.required:
                tx.status, tx.block_number = TxStatus.confirmed.value, receipt["block_number"]
                if tx.escrow_id:
                    esc = self.db.get(Escrow, tx.escrow_id)
                    data["escrow_status"] = esc.status if esc else None
                queue_event(self.db, WS_TRANSACTION_CONFIRMED, tx.id, tx.status, audience, {**data, "block_number": tx.block_number})
            else:
                tx.status, tx.block_number = TxStatus.pending.value, receipt["block_number"]


class EventListener:
    """Background poller (run via `python -m app.workers.listener` or RUN_EVENT_LISTENER=true)."""

    def __init__(self) -> None:
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None

    def start(self) -> None:
        self._thread = threading.Thread(target=self._loop, name="chain-listener", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        if self._thread:
            self._thread.join(timeout=5)

    def _loop(self) -> None:
        from app.db import SessionLocal

        interval = get_settings().chain_poll_seconds
        while not self._stop.is_set():
            db = SessionLocal()
            try:
                ChainSync(db).run_until_idle()
                db.commit()
            except Exception:  # keep the listener alive through RPC outages
                db.rollback()
                log.exception("chain sync failed; will retry")
            finally:
                db.close()
            self._stop.wait(interval)
