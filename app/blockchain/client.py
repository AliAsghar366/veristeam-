"""Chain access behind one stable internal interface.

`Web3ChainClient` talks to a real RPC node (Avalanche Fuji) with web3.py.
`MockChainClient` is an in-process simulation of the same contract rules for development and tests.
Both return identical event / receipt shapes so everything above this layer is oblivious.
"""
from __future__ import annotations

import threading
import time
from dataclasses import dataclass, field
from typing import Any, Protocol

from eth_utils import keccak, to_checksum_address

from app.blockchain import contracts as C
from app.core.config import Settings, get_settings
from app.core.errors import ChainUnavailable


class ChainRevert(Exception):
    """The contract rejected the call (invalid transition, unauthorized, over limit, ...)."""


@dataclass
class RawEvent:
    contract: str
    event: str
    args: dict[str, Any]
    transaction_hash: str
    log_index: int
    block_number: int
    block_hash: str


class ChainClient(Protocol):
    chain_id: int

    def contract_address(self, name: str) -> str: ...
    def block_number(self) -> int: ...
    def block_hash(self, number: int) -> str | None: ...
    def send(self, contract: str, function: str, args: list, *, value: int = 0, sender: str | None = None, role: str = "operator") -> str: ...
    def get_receipt(self, tx_hash: str) -> dict | None: ...
    def get_events(self, from_block: int, to_block: int) -> list[RawEvent]: ...
    def get_escrow_state(self, onchain_id: str) -> dict | None: ...
    def token_allowance(self, token: str, owner: str, spender: str) -> int: ...
    def now(self) -> int: ...


def _hex(b: bytes) -> str:
    return "0x" + bytes(b).hex()


def _error_selectors() -> dict[bytes, str]:
    out: dict[bytes, str] = {}
    for name in C.CONTRACT_NAMES:
        for entry in C.get_abi(name):
            if entry["type"] == "error":
                sig = f"{entry['name']}({','.join(i['type'] for i in entry['inputs'])})"
                out[keccak(text=sig)[:4]] = entry["name"]
    return out


def revert_reason(exc: BaseException) -> str:
    """Best-effort decode of a custom-error revert (e.g. `InvalidTransition`) from a node / tester exception."""
    import ast
    import re

    text = str(exc)
    m = re.search(r"(b'.*'|b\".*\")\s*$", text)
    if m:
        try:
            data = ast.literal_eval(m.group(1))
            return _error_selectors().get(bytes(data[:4]), text)
        except Exception:
            pass
    m = re.search(r"0x[0-9a-fA-F]{8}", text)
    if m:
        return _error_selectors().get(bytes.fromhex(m.group(0)[2:]), text)
    return text


def _norm(v: Any) -> Any:
    if isinstance(v, (bytes, bytearray)):
        return _hex(v)
    if isinstance(v, bool):
        return v
    if isinstance(v, int):
        return str(v)  # keep 256-bit values exact through JSON
    return v


# =========================================================================================
# Real chain
# =========================================================================================
class Web3ChainClient:
    def __init__(
        self, settings: Settings | None = None, *, w3=None, addresses: dict[str, str] | None = None,
        operator_address: str | None = None, arbiter_address: str | None = None,
    ):
        from web3 import HTTPProvider, Web3

        s = settings or get_settings()
        self.chain_id = s.chain_id
        self.w3 = w3 or Web3(HTTPProvider(s.chain_rpc_url, request_kwargs={"timeout": 15}))
        configured = addresses or {
            C.AGENT_REGISTRY: s.agent_registry_address,
            C.ESCROW_MANAGER: s.escrow_manager_address,
            C.PAYMENT_STREAM: s.payment_stream_address,
            C.VERIFICATION_REGISTRY: s.verification_registry_address,
        }
        missing = [k for k, v in configured.items() if not v]
        if missing:
            raise RuntimeError(f"Missing contract addresses for: {', '.join(missing)}")
        self._addresses = {k: to_checksum_address(v) for k, v in configured.items()}
        self._contracts = {
            name: self.w3.eth.contract(address=self._addresses[name], abi=C.get_abi(name)) for name in C.CONTRACT_NAMES
        }
        self._lock = threading.Lock()
        self._dev_operator, self._dev_arbiter = operator_address, arbiter_address  # unlocked dev-node accounts only
        self._accounts: dict = {}
        if s.operator_private_key:
            self._accounts["operator"] = self.w3.eth.account.from_key(s.operator_private_key)
        if s.arbiter_private_key:
            self._accounts["arbiter"] = self.w3.eth.account.from_key(s.arbiter_private_key)

    # -- helpers
    @property
    def operator_address(self) -> str:
        if "operator" in self._accounts:
            return self._accounts["operator"].address
        return self._dev_operator or self.w3.eth.accounts[0]  # dev/test nodes only

    @property
    def arbiter_address(self) -> str:
        if "arbiter" in self._accounts:
            return self._accounts["arbiter"].address
        return self._dev_arbiter or self.operator_address

    def _wrap(self, fn):
        from requests.exceptions import RequestException
        from web3.exceptions import ContractLogicError, Web3RPCError

        try:
            return fn()
        except ContractLogicError as exc:
            raise ChainRevert(revert_reason(exc)) from exc
        except Web3RPCError as exc:
            if "revert" in str(exc).lower():
                raise ChainRevert(revert_reason(exc)) from exc
            raise ChainUnavailable(f"RPC error: {exc}") from exc
        except (RequestException, ConnectionError, TimeoutError, OSError) as exc:
            raise ChainUnavailable(f"Chain RPC unreachable: {exc}") from exc
        except Exception as exc:  # eth-tester / provider specific revert types
            if exc.__class__.__name__ in ("TransactionFailed", "Revert"):
                raise ChainRevert(revert_reason(exc)) from exc
            raise

    def contract_address(self, name: str) -> str:
        return self._addresses[name]

    def block_number(self) -> int:
        return self._wrap(lambda: self.w3.eth.block_number)

    def block_hash(self, number: int) -> str | None:
        def go():
            try:
                return _hex(self.w3.eth.get_block(number)["hash"])
            except Exception as exc:  # block not found after reorg
                if "not found" in str(exc).lower():
                    return None
                raise

        return self._wrap(go)

    def now(self) -> int:
        return self._wrap(lambda: self.w3.eth.get_block("latest")["timestamp"])

    def send(self, contract: str, function: str, args: list, *, value: int = 0, sender: str | None = None, role: str = "operator") -> str:
        fn = getattr(self._contracts[contract].functions, function)(*args)
        if sender is not None:  # unlocked-account dev nodes (tests)
            return _hex(self._wrap(lambda: fn.transact({"from": sender, "value": value})))
        account = self._accounts.get(role) or self._accounts.get("operator")
        if account is None:  # dev/test nodes with unlocked accounts
            frm = self.arbiter_address if role == "arbiter" else self.operator_address
            return _hex(self._wrap(lambda: fn.transact({"from": frm, "value": value})))
        with self._lock:
            def build_and_send():
                nonce = self.w3.eth.get_transaction_count(account.address, "pending")
                gas = fn.estimate_gas({"from": account.address, "value": value})
                tx = fn.build_transaction(
                    {"from": account.address, "value": value, "nonce": nonce, "gas": int(gas * 1.25), "chainId": self.chain_id}
                )
                signed = account.sign_transaction(tx)
                return self.w3.eth.send_raw_transaction(signed.raw_transaction)

            return _hex(self._wrap(build_and_send))

    def get_receipt(self, tx_hash: str) -> dict | None:
        def go():
            try:
                r = self.w3.eth.get_transaction_receipt(tx_hash)
            except Exception as exc:
                if "not found" in str(exc).lower():
                    return None
                raise
            return {"status": int(r["status"]), "block_number": int(r["blockNumber"]), "block_hash": _hex(r["blockHash"])}

        return self._wrap(go)

    def get_events(self, from_block: int, to_block: int) -> list[RawEvent]:
        def go():
            out: list[RawEvent] = []
            for cname, names in C.WATCHED_EVENTS.items():
                contract = self._contracts[cname]
                for ename in names:
                    for log in contract.events[ename].get_logs(from_block=from_block, to_block=to_block):
                        out.append(
                            RawEvent(
                                contract=cname,
                                event=ename,
                                args={k: _norm(v) for k, v in dict(log["args"]).items()},
                                transaction_hash=_hex(log["transactionHash"]),
                                log_index=int(log["logIndex"]),
                                block_number=int(log["blockNumber"]),
                                block_hash=_hex(log["blockHash"]),
                            )
                        )
            out.sort(key=lambda e: (e.block_number, e.log_index))
            return out

        return self._wrap(go)

    def token_allowance(self, token: str, owner: str, spender: str) -> int:
        erc20 = self.w3.eth.contract(address=token, abi=C.ERC20_ABI)
        return int(self._wrap(lambda: erc20.functions.allowance(owner, spender).call()))

    def get_escrow_state(self, onchain_id: str) -> dict | None:
        def go():
            payer, provider, amount, released, refunded, deadline, status, stream_mode = (
                self._contracts[C.ESCROW_MANAGER].functions.escrowInfo(onchain_id).call()
            )
            if status == 0:
                return None
            return {
                "payer": payer, "provider": provider, "amount": int(amount), "released": int(released),
                "refunded": int(refunded), "deadline": int(deadline), "status": int(status), "stream_mode": bool(stream_mode),
            }

        return self._wrap(go)


# =========================================================================================
# In-process simulation (mirrors the Solidity rules; verified against the real contracts in tests)
# =========================================================================================
# EscrowManager.Status
_NONE, _CREATED, _FUNDED, _IN_PROGRESS, _AWAITING, _VERIFIED, _AUTHORIZED, _RELEASED, _REJECTED, _DISPUTED, _RESOLUTION, _REFUNDED, _CANCELLED = range(13)


@dataclass
class _MockEscrow:
    payer: str
    provider: str
    amount: int
    deadline: int
    stream_mode: bool
    token: str = ""  # "" = native coin
    task_id: str = ""
    status: int = _CREATED
    released: int = 0
    refunded: int = 0
    status_at: int = 0


@dataclass
class _MockStream:
    escrow_id: str
    limit: int
    settled: int = 0
    nonce: int = 0
    status: int = 1  # 1 active, 2 stopped


@dataclass
class MockChainClient:
    simulates_wallets = True  # can act as any payer wallet (dev convenience only)
    chain_id: int = 43113
    dispute_window: int = 86400
    operator: str = field(default_factory=lambda: to_checksum_address(keccak(text="operator")[-20:]))
    arbiter: str = field(default_factory=lambda: to_checksum_address(keccak(text="arbiter")[-20:]))

    def __post_init__(self) -> None:
        self._lock = threading.RLock()
        self._block = 1
        self._time_offset = 0
        self.offline = False
        self._escrows: dict[str, _MockEscrow] = {}
        self._streams: dict[str, _MockStream] = {}
        self._allocated: dict[str, int] = {}
        self._verifications: dict[str, tuple] = {}
        self._exec_used: set[tuple] = set()
        self._artifact_task: dict[str, str] = {}
        self._agents: dict[str, dict] = {}
        self._events: list[RawEvent] = []
        self._receipts: dict[str, dict] = {}
        self._tx_counter = 0
        self._pending_logs: list[tuple[str, str, dict]] = []
        self.balances: dict[str, int] = {}
        self.token_balances: dict[tuple[str, str], int] = {}
        self.allowances: dict[tuple[str, str, str], int] = {}
        self.hash_overrides: dict[int, str] = {}  # test hook to simulate reorgs

    # -- test controls
    def advance_time(self, seconds: int) -> None:
        self._time_offset += seconds

    def mine(self, blocks: int = 1) -> None:
        with self._lock:
            self._block += blocks

    def reorg_from(self, block: int) -> None:
        """Simulate a reorg: block hashes and logs at/after `block` are replaced."""
        with self._lock:
            self._events = [e for e in self._events if e.block_number < block]
            for n in range(block, self._block + 1):
                self.hash_overrides[n] = "0x" + keccak(text=f"reorg{n}{time.time()}").hex()

    # -- interface
    def now(self) -> int:
        return int(time.time()) + self._time_offset

    def contract_address(self, name: str) -> str:
        return to_checksum_address(keccak(text=f"mock-{name}")[-20:])

    def block_number(self) -> int:
        self._check()
        return self._block

    def block_hash(self, number: int) -> str | None:
        self._check()
        if number > self._block:
            return None
        return self.hash_overrides.get(number, "0x" + keccak(text=f"block{number}").hex())

    def get_receipt(self, tx_hash: str) -> dict | None:
        self._check()
        return self._receipts.get(tx_hash)

    def get_events(self, from_block: int, to_block: int) -> list[RawEvent]:
        self._check()
        return [e for e in self._events if from_block <= e.block_number <= to_block]

    def get_escrow_state(self, onchain_id: str) -> dict | None:
        self._check()
        e = self._escrows.get(onchain_id)
        if not e:
            return None
        return {
            "payer": e.payer, "provider": e.provider, "amount": e.amount, "released": e.released,
            "refunded": e.refunded, "deadline": e.deadline, "status": e.status, "stream_mode": e.stream_mode,
        }

    def _check(self) -> None:
        if self.offline:
            raise ChainUnavailable("Chain RPC unreachable (simulated outage)")

    def _emit(self, contract: str, event: str, args: dict) -> None:
        self._pending_logs.append((contract, event, {k: _norm(v) for k, v in args.items()}))

    def send(self, contract: str, function: str, args: list, *, value: int = 0, sender: str | None = None, role: str = "operator") -> str:
        self._check()
        with self._lock:
            snapshot = self._snapshot()
            self._pending_logs = []
            try:
                getattr(self, f"_{contract}_{function}")(sender or (self.arbiter if role == "arbiter" else self.operator), value, *args)
            except ChainRevert:
                self._restore(snapshot)
                self._pending_logs = []
                raise
            self._block += 1
            self._tx_counter += 1
            tx_hash = "0x" + keccak(text=f"tx{self._tx_counter}{contract}{function}{self._block}").hex()
            bh = self.block_hash(self._block)
            for i, (c, ev, a) in enumerate(self._pending_logs):
                self._events.append(RawEvent(c, ev, a, tx_hash, i, self._block, bh))
            self._receipts[tx_hash] = {"status": 1, "block_number": self._block, "block_hash": bh}
            self._pending_logs = []
            return tx_hash

    # -- state snapshot for revert emulation
    def _snapshot(self):
        import copy

        return copy.deepcopy(
            (self._escrows, self._streams, self._allocated, self._verifications, self._exec_used, self._artifact_task, self._agents, self.balances, self.token_balances, self.allowances)
        )

    def _restore(self, snap) -> None:
        (self._escrows, self._streams, self._allocated, self._verifications, self._exec_used, self._artifact_task, self._agents, self.balances, self.token_balances, self.allowances) = snap

    # -- helpers
    def _op(self, sender: str) -> None:
        if sender != self.operator:
            raise ChainRevert("NotOperator")

    def _pay(self, to: str, amount: int, token: str = "") -> None:
        if not amount:
            return
        if token:
            self.token_balances[(token, to)] = self.token_balances.get((token, to), 0) + amount
        else:
            self.balances[to] = self.balances.get(to, 0) + amount

    def token_allowance(self, token: str, owner: str, spender: str) -> int:
        self._check()
        return self.allowances.get((token, owner, "escrow"), 0)

    # test / dev helpers acting as the token contract
    def mint(self, token: str, to: str, amount: int) -> None:
        self.token_balances[(token, to)] = self.token_balances.get((token, to), 0) + amount

    def _ERC20_approve(self, sender, value, token, spender, amount):
        self.allowances[(token, sender, "escrow")] = amount

    def _ERC20_mint(self, sender, value, token, to, amount):
        self.mint(token, to, amount)

    def _esc(self, eid: str) -> _MockEscrow:
        e = self._escrows.get(eid)
        if not e:
            raise ChainRevert("UnknownEscrow")
        return e

    def _set(self, eid: str, e: _MockEscrow, nxt: int) -> None:
        prev = e.status
        e.status, e.status_at = nxt, self.now()
        self._emit(C.ESCROW_MANAGER, "StatusChanged", {"id": eid, "previous": prev, "current": nxt})

    # -- EscrowManager
    def _EscrowManager_createEscrow(self, sender, value, eid, task_id, payer, provider, token, amount, deadline, stream_mode):
        self._op(sender)
        token = "" if token == "0x" + "00" * 20 else token
        if payer == provider or amount == 0 or deadline <= self.now() or task_id == "0x" + "00" * 32:
            raise ChainRevert("InvalidArgument")
        if eid in self._escrows:
            raise ChainRevert("EscrowExists")
        self._escrows[eid] = _MockEscrow(payer, provider, amount, deadline, stream_mode, token=token, task_id=task_id, status_at=self.now())
        self._emit(C.ESCROW_MANAGER, "EscrowCreated", {"id": eid, "payer": payer, "provider": provider, "taskId": task_id, "token": token or "0x" + "00" * 20, "amount": amount, "deadline": deadline, "streamMode": stream_mode})
        self._emit(C.ESCROW_MANAGER, "StatusChanged", {"id": eid, "previous": 0, "current": _CREATED})

    def _EscrowManager_fund(self, sender, value, eid):
        e = self._esc(eid)
        if sender != e.payer:
            raise ChainRevert("NotAuthorized")
        if e.status != _CREATED:
            raise ChainRevert("InvalidTransition")
        if self.now() >= e.deadline:
            raise ChainRevert("DeadlinePassed")
        if e.token:
            if value != 0:
                raise ChainRevert("WrongAmount")
            if self.allowances.get((e.token, sender, "escrow"), 0) < e.amount or self.token_balances.get((e.token, sender), 0) < e.amount:
                raise ChainRevert("TransferFailed")
            self.allowances[(e.token, sender, "escrow")] -= e.amount
            self.token_balances[(e.token, sender)] -= e.amount
        elif value != e.amount:
            raise ChainRevert("WrongAmount")
        self._set(eid, e, _FUNDED)
        self._emit(C.ESCROW_MANAGER, "EscrowFunded", {"id": eid, "payer": sender, "token": e.token or "0x" + "00" * 20, "amount": e.amount})

    def _EscrowManager_cancel(self, sender, value, eid):
        e = self._esc(eid)
        if sender != e.payer and sender != self.operator:
            raise ChainRevert("NotAuthorized")
        if e.status != _CREATED:
            raise ChainRevert("InvalidTransition")
        self._set(eid, e, _CANCELLED)

    def _EscrowManager_startTask(self, sender, value, eid):
        self._op(sender)
        e = self._esc(eid)
        if e.status != _FUNDED:
            raise ChainRevert("InvalidTransition")
        self._set(eid, e, _IN_PROGRESS)

    def _EscrowManager_submitWork(self, sender, value, eid, artifact_hash):
        self._op(sender)
        e = self._esc(eid)
        if e.status != _IN_PROGRESS:
            raise ChainRevert("InvalidTransition")
        if self.now() > e.deadline:
            raise ChainRevert("DeadlinePassed")
        self._set(eid, e, _AWAITING)

    def _EscrowManager_recordVerification(self, sender, value, eid, ok):
        self._op(sender)
        e = self._esc(eid)
        if e.status != _AWAITING:
            raise ChainRevert("InvalidTransition")
        self._set(eid, e, _VERIFIED if ok else _REJECTED)

    def _EscrowManager_authorizeSettlement(self, sender, value, eid):
        self._op(sender)
        e = self._esc(eid)
        if e.status != _VERIFIED:
            raise ChainRevert("InvalidTransition")
        self._set(eid, e, _AUTHORIZED)

    def _EscrowManager_release(self, sender, value, eid):
        e = self._esc(eid)
        if sender not in (e.payer, e.provider, self.operator):
            raise ChainRevert("NotAuthorized")
        if e.status != _AUTHORIZED:
            raise ChainRevert("InvalidTransition")
        remaining = e.amount - e.released - e.refunded
        prov, payer = (0, remaining) if e.stream_mode else (remaining, 0)
        e.released += prov
        e.refunded += payer
        self._set(eid, e, _RELEASED)
        self._emit(C.ESCROW_MANAGER, "PaymentReleased", {"id": eid, "provider": e.provider, "providerAmount": prov, "payerAmount": payer})
        self._pay(e.provider, prov, e.token)
        self._pay(e.payer, payer, e.token)

    def _EscrowManager_refund(self, sender, value, eid):
        e = self._esc(eid)
        if sender != e.payer and sender != self.operator:
            raise ChainRevert("NotAuthorized")
        if e.status == _REJECTED:
            if self.now() < e.status_at + self.dispute_window:
                raise ChainRevert("DisputeWindowOpen")
        elif e.status in (_FUNDED, _IN_PROGRESS, _AWAITING):
            if self.now() <= e.deadline:
                raise ChainRevert("DeadlineNotPassed")
        else:
            raise ChainRevert("InvalidTransition")
        amount = e.amount - e.released - e.refunded
        e.refunded += amount
        self._set(eid, e, _REFUNDED)
        self._emit(C.ESCROW_MANAGER, "PaymentRefunded", {"id": eid, "payer": e.payer, "amount": amount})
        self._pay(e.payer, amount, e.token)

    def _EscrowManager_openDispute(self, sender, value, eid, reason):
        e = self._esc(eid)
        if sender not in (e.payer, e.provider, self.operator):
            raise ChainRevert("NotAuthorized")
        if e.status not in (_IN_PROGRESS, _AWAITING, _REJECTED):
            raise ChainRevert("InvalidTransition")
        self._set(eid, e, _DISPUTED)
        self._emit(C.ESCROW_MANAGER, "DisputeOpened", {"id": eid, "by": sender, "reason": reason})

    def _EscrowManager_resolveDispute(self, sender, value, eid, provider_amount):
        if sender != self.arbiter:
            raise ChainRevert("NotArbiter")
        e = self._esc(eid)
        if e.status != _DISPUTED:
            raise ChainRevert("InvalidTransition")
        remaining = e.amount - e.released - e.refunded
        if provider_amount > remaining:
            raise ChainRevert("ExceedsEscrow")
        payer_amount = remaining - provider_amount
        e.released += provider_amount
        e.refunded += payer_amount
        self._set(eid, e, _REFUNDED if provider_amount == 0 else _RESOLUTION)
        self._emit(C.ESCROW_MANAGER, "DisputeResolved", {"id": eid, "providerAmount": provider_amount, "payerAmount": payer_amount})
        if payer_amount:
            self._emit(C.ESCROW_MANAGER, "PaymentRefunded", {"id": eid, "payer": e.payer, "amount": payer_amount})
        self._pay(e.provider, provider_amount, e.token)
        self._pay(e.payer, payer_amount, e.token)

    # -- PaymentStream
    def _PaymentStream_createStream(self, sender, value, sid, eid, rate, limit):
        self._op(sender)
        if limit == 0 or sid in self._streams:
            raise ChainRevert("InvalidArgument")
        e = self._escrows.get(eid)
        if e is None or e.amount == 0:
            raise ChainRevert("InvalidArgument")
        if not e.stream_mode:
            raise ChainRevert("NotStreamMode")
        if self._allocated.get(eid, 0) + limit > e.amount:
            raise ChainRevert("ExceedsEscrow")
        self._allocated[eid] = self._allocated.get(eid, 0) + limit
        self._streams[sid] = _MockStream(eid, limit)
        self._emit(C.PAYMENT_STREAM, "StreamCreated", {"streamId": sid, "escrowId": eid, "rate": rate, "authorizedLimit": limit})

    def _PaymentStream_checkpoint(self, sender, value, sid, cumulative, nonce):
        self._op(sender)
        s = self._streams.get(sid)
        if not s:
            raise ChainRevert("UnknownStream")
        if s.status != 1:
            raise ChainRevert("NotActive")
        if nonce != s.nonce + 1:
            raise ChainRevert("BadNonce")
        if cumulative <= s.settled:
            raise ChainRevert("InvalidArgument")
        if cumulative > s.limit:
            raise ChainRevert("OverLimit")
        delta = cumulative - s.settled
        s.settled, s.nonce = cumulative, nonce
        self._emit(C.PAYMENT_STREAM, "StreamCheckpoint", {"streamId": sid, "nonce": nonce, "cumulative": cumulative, "delta": delta})
        e = self._escrows[s.escrow_id]
        if not e.stream_mode:
            raise ChainRevert("NotStreamMode")
        if e.status not in (_FUNDED, _IN_PROGRESS, _AWAITING):
            raise ChainRevert("InvalidTransition")
        if delta > e.amount - e.released - e.refunded:
            raise ChainRevert("ExceedsEscrow")
        e.released += delta
        self._emit(C.ESCROW_MANAGER, "StreamPayout", {"id": s.escrow_id, "provider": e.provider, "amount": delta})
        self._pay(e.provider, delta, e.token)

    def _PaymentStream_stopStream(self, sender, value, sid):
        s = self._streams.get(sid)
        if not s:
            raise ChainRevert("UnknownStream")
        if s.status != 1:
            raise ChainRevert("NotActive")
        e = self._escrows[s.escrow_id]
        if sender not in (e.payer, e.provider, self.operator):
            raise ChainRevert("NotAuthorized")
        s.status = 2
        self._allocated[s.escrow_id] -= s.limit - s.settled
        self._emit(C.PAYMENT_STREAM, "StreamStopped", {"streamId": sid, "settled": s.settled})

    # -- VerificationRegistry (status: 2 VERIFIED, 3 REJECTED, 4 EXPIRED)
    def _VerificationRegistry_recordVerification(self, sender, value, vid, task_id, exec_id, artifact_hash, status):
        self._op(sender)
        if status in (0, 1):
            raise ChainRevert("InvalidArgument")
        if vid in self._verifications:
            raise ChainRevert("AlreadyRecorded")
        key = (task_id, exec_id)
        if key in self._exec_used:
            raise ChainRevert("ProofReplay")
        zero = "0x" + "00" * 32
        if artifact_hash != zero:
            bound = self._artifact_task.get(artifact_hash)
            if bound and bound != task_id:
                raise ChainRevert("ProofReplay")
            self._artifact_task[artifact_hash] = task_id
        self._exec_used.add(key)
        self._verifications[vid] = (task_id, exec_id, artifact_hash, status)
        self._emit(C.VERIFICATION_REGISTRY, "VerificationRecorded", {"verificationId": vid, "taskId": task_id, "executionId": exec_id, "artifactHash": artifact_hash, "status": status})

    def _VerificationRegistry_markDisputed(self, sender, value, vid):
        self._op(sender)
        rec = self._verifications.get(vid)
        if not rec:
            raise ChainRevert("UnknownVerification")
        if rec[3] not in (2, 3):
            raise ChainRevert("InvalidTransition")
        self._verifications[vid] = (*rec[:3], 5)
        self._emit(C.VERIFICATION_REGISTRY, "VerificationStatusChanged", {"verificationId": vid, "previous": rec[3], "current": 5})

    # -- AgentRegistry
    def _AgentRegistry_registerAgent(self, sender, value, aid, wallet, metadata_hash, status):
        self._op(sender)
        if aid in self._agents:
            raise ChainRevert("AlreadyRegistered")
        self._agents[aid] = {"wallet": wallet, "status": status}
        self._emit(C.AGENT_REGISTRY, "AgentRegistered", {"agentId": aid, "wallet": wallet, "metadataHash": metadata_hash, "status": status})

    def _AgentRegistry_setStatus(self, sender, value, aid, status):
        self._op(sender)
        a = self._agents.get(aid)
        if not a:
            raise ChainRevert("UnknownAgent")
        prev, a["status"] = a["status"], status
        self._emit(C.AGENT_REGISTRY, "AgentStatusChanged", {"agentId": aid, "previous": prev, "current": status})

    def _AgentRegistry_updateMetadata(self, sender, value, aid, metadata_hash):
        self._op(sender)
        if aid not in self._agents:
            raise ChainRevert("UnknownAgent")


# =========================================================================================
_client: ChainClient | None = None
_client_lock = threading.Lock()


def get_chain_client() -> ChainClient:
    global _client
    with _client_lock:
        if _client is None:
            s = get_settings()
            _client = MockChainClient(chain_id=s.chain_id) if s.chain_mode == "mock" else Web3ChainClient(s)
        return _client


def set_chain_client(client: ChainClient | None) -> None:
    global _client
    with _client_lock:
        _client = client
