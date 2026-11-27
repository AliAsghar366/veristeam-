"""Executes the real compiled Solidity contracts on an in-process EVM (py-evm via eth-tester).

These mirror the Foundry tests in contracts/test and cover: valid funding, unauthorized release,
invalid transitions, duplicate settlement, refunds, overspending and reentrancy protection.
"""
from __future__ import annotations

from pathlib import Path

import pytest
import solcx
from eth_utils import keccak
from web3 import EthereumTesterProvider, Web3

from app.blockchain import contracts as C

ROOT = Path(__file__).resolve().parents[2]
WEI = 10**15
DAY = 86400
ZERO = "0x" + "00" * 20
TOKEN_UNIT = 10**6

# EscrowManager.Status
CREATED, FUNDED, IN_PROGRESS, AWAITING, VERIFIED, AUTHORIZED, RELEASED, REJECTED, DISPUTED, RESOLUTION, REFUNDED, CANCELLED = range(1, 13)


def b32(s: str) -> bytes:
    return keccak(text=s)


@pytest.fixture
def evm():
    w3 = Web3(EthereumTesterProvider())
    acc = w3.eth.accounts
    ctx = type("Ctx", (), {})()
    ctx.w3, ctx.owner, ctx.operator, ctx.payer, ctx.provider, ctx.stranger = w3, acc[0], acc[1], acc[2], acc[3], acc[4]

    def deploy(name, *args, abi=None, bytecode=None, frm=None):
        abi = abi or C.get_abi(name)
        bytecode = bytecode or C.get_bytecode(name)
        tx = w3.eth.contract(abi=abi, bytecode=bytecode).constructor(*args).transact({"from": frm or ctx.owner})
        return w3.eth.contract(address=w3.eth.wait_for_transaction_receipt(tx)["contractAddress"], abi=abi)

    ctx.deploy = deploy
    ctx.escrow = deploy("EscrowManager", ctx.owner, ctx.operator, DAY)
    ctx.stream = deploy("PaymentStream", ctx.owner, ctx.operator, ctx.escrow.address)
    ctx.escrow.functions.setStreamModule(ctx.stream.address).transact({"from": ctx.owner})
    ctx.verif = deploy("VerificationRegistry", ctx.owner, ctx.operator)
    ctx.registry = deploy("AgentRegistry", ctx.owner, ctx.operator)

    def now():
        return w3.eth.get_block("latest")["timestamp"]

    def warp(seconds):
        w3.provider.ethereum_tester.time_travel(now() + seconds)
        w3.provider.ethereum_tester.mine_block()

    ctx.now, ctx.warp = now, warp

    def revert_name(fn, *args, frm, value=0):
        """Calls fn and returns the custom-error name it reverts with."""
        with pytest.raises(Exception) as ei:
            fn(*args).transact({"from": frm, "value": value})
        text = str(ei.value)
        import ast
        import re

        m = re.search(r"(b'.*'|b\".*\")\s*$", text)
        selector = ast.literal_eval(m.group(1))[:4] if m else b""
        for entry in C.get_abi("EscrowManager") + C.get_abi("PaymentStream") + C.get_abi("VerificationRegistry") + C.get_abi("AgentRegistry"):
            if entry["type"] == "error":
                sig = f"{entry['name']}({','.join(i['type'] for i in entry['inputs'])})"
                if keccak(text=sig)[:4] == selector:
                    return entry["name"]
        return text

    ctx.revert_name = revert_name

    def new_escrow(eid="e1", amount=WEI, stream=False, deadline=None, token=ZERO):
        id_ = b32(eid)
        ctx.escrow.functions.createEscrow(id_, b32("task-" + eid), ctx.payer, ctx.provider, token, amount, deadline or now() + 7 * DAY, stream).transact({"from": ctx.operator})
        return id_

    def fund(id_, amount=WEI):
        ctx.escrow.functions.fund(id_).transact({"from": ctx.payer, "value": amount})

    def to_authorized(id_):
        op = {"from": ctx.operator}
        ctx.escrow.functions.startTask(id_).transact(op)
        ctx.escrow.functions.submitWork(id_, b32("artifact")).transact(op)
        ctx.escrow.functions.recordVerification(id_, True).transact(op)
        ctx.escrow.functions.authorizeSettlement(id_).transact(op)

    ctx.new_escrow, ctx.fund, ctx.to_authorized = new_escrow, fund, to_authorized
    ctx.bal = lambda a: w3.eth.get_balance(a)
    ctx.status = lambda id_: ctx.escrow.functions.statusOf(id_).call()
    return ctx


# ------------------------------------------------------------------ escrow lifecycle
def test_full_lifecycle_pays_provider_once(evm):
    id_ = evm.new_escrow()
    before = evm.bal(evm.provider)
    evm.fund(id_)
    assert evm.bal(evm.escrow.address) == WEI
    evm.to_authorized(id_)
    evm.escrow.functions.release(id_).transact({"from": evm.operator})  # gas is paid by the caller, so use a neutral account
    assert evm.bal(evm.provider) - before == WEI and evm.bal(evm.escrow.address) == 0
    assert evm.status(id_) == RELEASED
    assert evm.revert_name(evm.escrow.functions.release, id_, frm=evm.operator) == "InvalidTransition"  # duplicate settlement


def test_funding_rules(evm):
    id_ = evm.new_escrow()
    assert evm.revert_name(evm.escrow.functions.fund, id_, frm=evm.stranger, value=WEI) == "NotAuthorized"
    assert evm.revert_name(evm.escrow.functions.fund, id_, frm=evm.payer, value=WEI - 1) == "WrongAmount"
    assert evm.revert_name(evm.escrow.functions.fund, id_, frm=evm.payer, value=WEI + 1) == "WrongAmount"
    evm.fund(id_)
    assert evm.revert_name(evm.escrow.functions.fund, id_, frm=evm.payer, value=WEI) == "InvalidTransition"  # no double funding


def test_provider_cannot_release_by_claiming_completion(evm):
    id_ = evm.new_escrow()
    evm.fund(id_)
    for status_setup in range(3):
        assert evm.revert_name(evm.escrow.functions.release, id_, frm=evm.provider) == "InvalidTransition"
        if status_setup == 0:
            evm.escrow.functions.startTask(id_).transact({"from": evm.operator})
        elif status_setup == 1:
            evm.escrow.functions.submitWork(id_, b32("a")).transact({"from": evm.operator})
    # provider cannot self-verify / authorize
    assert evm.revert_name(evm.escrow.functions.recordVerification, id_, True, frm=evm.provider) == "NotOperator"
    assert evm.revert_name(evm.escrow.functions.authorizeSettlement, id_, frm=evm.provider) == "NotOperator"
    assert evm.revert_name(evm.escrow.functions.authorizeSettlement, id_, frm=evm.operator) == "InvalidTransition"  # not VERIFIED yet
    assert evm.bal(evm.escrow.address) == WEI


def test_strangers_cannot_release_or_refund(evm):
    id_ = evm.new_escrow()
    evm.fund(id_)
    evm.to_authorized(id_)
    assert evm.revert_name(evm.escrow.functions.release, id_, frm=evm.stranger) == "NotAuthorized"
    assert evm.revert_name(evm.escrow.functions.refund, id_, frm=evm.stranger) == "NotAuthorized"


def test_invalid_transitions(evm):
    id_ = evm.new_escrow()
    op = {"from": evm.operator}
    assert evm.revert_name(evm.escrow.functions.startTask, id_, frm=evm.operator) == "InvalidTransition"  # unfunded
    evm.fund(id_)
    assert evm.revert_name(evm.escrow.functions.submitWork, id_, b32("x"), frm=evm.operator) == "InvalidTransition"
    evm.escrow.functions.startTask(id_).transact(op)
    assert evm.revert_name(evm.escrow.functions.startTask, id_, frm=evm.operator) == "InvalidTransition"
    assert evm.revert_name(evm.escrow.functions.recordVerification, id_, True, frm=evm.operator) == "InvalidTransition"
    assert evm.revert_name(evm.escrow.functions.createEscrow, id_, b32("t"), evm.payer, evm.provider, ZERO, 1, evm.now() + 100, False, frm=evm.operator) == "EscrowExists"
    assert evm.revert_name(evm.escrow.functions.startTask, b32("nope"), frm=evm.operator) == "UnknownEscrow"


def test_createEscrow_validation_and_access(evm):
    assert evm.revert_name(evm.escrow.functions.createEscrow, b32("a"), b32("t"), evm.payer, evm.provider, ZERO, WEI, evm.now() + 99, False, frm=evm.stranger) == "NotOperator"
    assert evm.revert_name(evm.escrow.functions.createEscrow, b32("a"), b32("t"), evm.payer, evm.payer, ZERO, WEI, evm.now() + 99, False, frm=evm.operator) == "InvalidArgument"
    assert evm.revert_name(evm.escrow.functions.createEscrow, b32("a"), b32("t"), evm.payer, evm.provider, ZERO, 0, evm.now() + 99, False, frm=evm.operator) == "InvalidArgument"
    assert evm.revert_name(evm.escrow.functions.createEscrow, b32("a"), b32("t"), evm.payer, evm.provider, ZERO, WEI, evm.now() - 1, False, frm=evm.operator) == "InvalidArgument"


def test_refund_after_deadline_and_rejection_window(evm):
    id_ = evm.new_escrow(deadline=evm.now() + DAY)
    evm.fund(id_)
    assert evm.revert_name(evm.escrow.functions.refund, id_, frm=evm.payer) == "DeadlineNotPassed"
    before = evm.bal(evm.payer)
    evm.warp(DAY + 10)
    evm.escrow.functions.refund(id_).transact({"from": evm.operator})
    assert evm.bal(evm.payer) - before == WEI and evm.status(id_) == REFUNDED
    assert evm.revert_name(evm.escrow.functions.refund, id_, frm=evm.payer) == "InvalidTransition"

    id2 = evm.new_escrow("e2")
    evm.fund(id2)
    op = {"from": evm.operator}
    evm.escrow.functions.startTask(id2).transact(op)
    evm.escrow.functions.submitWork(id2, b32("a")).transact(op)
    evm.escrow.functions.recordVerification(id2, False).transact(op)
    assert evm.status(id2) == REJECTED
    assert evm.revert_name(evm.escrow.functions.refund, id2, frm=evm.payer) == "DisputeWindowOpen"
    evm.warp(DAY + 5)
    evm.escrow.functions.refund(id2).transact({"from": evm.payer})
    assert evm.status(id2) == REFUNDED


def test_authorized_settlement_cannot_be_refunded(evm):
    id_ = evm.new_escrow(deadline=evm.now() + DAY)
    evm.fund(id_)
    evm.to_authorized(id_)
    evm.warp(2 * DAY)
    assert evm.revert_name(evm.escrow.functions.refund, id_, frm=evm.payer) == "InvalidTransition"


def test_dispute_resolution_split_and_access(evm):
    id_ = evm.new_escrow()
    evm.fund(id_)
    evm.escrow.functions.startTask(id_).transact({"from": evm.operator})
    assert evm.revert_name(evm.escrow.functions.openDispute, id_, b32("why"), frm=evm.stranger) == "NotAuthorized"
    evm.escrow.functions.openDispute(id_, b32("why")).transact({"from": evm.provider})
    assert evm.status(id_) == DISPUTED
    assert evm.revert_name(evm.escrow.functions.refund, id_, frm=evm.payer) == "InvalidTransition"
    assert evm.revert_name(evm.escrow.functions.resolveDispute, id_, 1, frm=evm.operator) == "NotArbiter"
    assert evm.revert_name(evm.escrow.functions.resolveDispute, id_, WEI + 1, frm=evm.owner) == "ExceedsEscrow"
    p0, q0 = evm.bal(evm.provider), evm.bal(evm.payer)
    evm.escrow.functions.resolveDispute(id_, 400).transact({"from": evm.owner})
    assert evm.bal(evm.provider) - p0 == 400 and evm.bal(evm.payer) - q0 == WEI - 400
    assert evm.status(id_) == RESOLUTION and evm.bal(evm.escrow.address) == 0


def test_pause_blocks_state_changes(evm):
    id_ = evm.new_escrow()
    evm.escrow.functions.pause().transact({"from": evm.owner})
    assert evm.revert_name(evm.escrow.functions.fund, id_, frm=evm.payer, value=WEI) == "ContractPaused"
    assert evm.revert_name(evm.escrow.functions.pause, frm=evm.stranger) == "NotOwner"
    evm.escrow.functions.unpause().transact({"from": evm.owner})
    evm.fund(id_)


def test_reentrancy_cannot_double_pay(evm):
    art = solcx.compile_files([str(ROOT / "contracts/test/ReentrantReceiver.sol")], output_values=["abi", "bin"], solc_version="0.8.24", evm_version="cancun")
    abi, bytecode = next((v["abi"], "0x" + v["bin"]) for k, v in art.items() if k.endswith(":ReentrantReceiver"))
    attacker = evm.deploy("ReentrantReceiver", evm.escrow.address, abi=abi, bytecode=bytecode)
    id_ = b32("evil")
    evm.escrow.functions.createEscrow(id_, b32("t"), evm.payer, attacker.address, ZERO, WEI, evm.now() + DAY, False).transact({"from": evm.operator})
    evm.fund(id_)
    # bystander escrow holding extra funds that a successful re-entrancy could drain
    other = evm.new_escrow("bystander", amount=5 * WEI)
    evm.fund(other, 5 * WEI)
    evm.to_authorized(id_)
    evm.escrow.functions.release(id_).transact({"from": evm.operator})
    assert attacker.functions.attempted().call() is True
    assert attacker.functions.reentered().call() is False
    assert evm.bal(attacker.address) == WEI  # paid exactly once
    assert evm.bal(evm.escrow.address) == 5 * WEI  # bystander funds untouched


# ------------------------------------------------------------------ payment streams
def test_stream_checkpoints_limits_and_nonces(evm):
    esc = evm.new_escrow("s1", amount=10 * WEI, stream=True)
    evm.fund(esc, 10 * WEI)
    sid, op = b32("stream1"), {"from": evm.operator}
    assert evm.revert_name(evm.stream.functions.createStream, sid, evm.new_escrow("fixed"), 1, WEI, frm=evm.operator) == "NotStreamMode"
    assert evm.revert_name(evm.stream.functions.createStream, sid, esc, 1, 11 * WEI, frm=evm.operator) == "ExceedsEscrow"
    evm.stream.functions.createStream(sid, esc, 1, 6 * WEI).transact(op)
    assert evm.revert_name(evm.stream.functions.createStream, b32("s2"), esc, 1, 5 * WEI, frm=evm.operator) == "ExceedsEscrow"  # sum of limits > deposit
    assert evm.revert_name(evm.stream.functions.checkpoint, sid, WEI, 1, frm=evm.stranger) == "NotOperator"
    before = evm.bal(evm.provider)
    evm.stream.functions.checkpoint(sid, 2 * WEI, 1).transact(op)
    assert evm.bal(evm.provider) - before == 2 * WEI
    assert evm.revert_name(evm.stream.functions.checkpoint, sid, 3 * WEI, 1, frm=evm.operator) == "BadNonce"  # duplicate nonce
    assert evm.revert_name(evm.stream.functions.checkpoint, sid, 2 * WEI, 2, frm=evm.operator) == "InvalidArgument"  # no progress
    assert evm.revert_name(evm.stream.functions.checkpoint, sid, 6 * WEI + 1, 2, frm=evm.operator) == "OverLimit"  # overspending
    evm.stream.functions.checkpoint(sid, 6 * WEI, 2).transact(op)
    assert evm.bal(evm.provider) - before == 6 * WEI
    evm.stream.functions.stopStream(sid).transact({"from": evm.payer})
    assert evm.revert_name(evm.stream.functions.checkpoint, sid, 6 * WEI, 3, frm=evm.operator) == "NotActive"
    # stream-mode release refunds the unstreamed 4 to the payer; provider is not paid twice
    evm.to_authorized(esc)
    payer_before = evm.bal(evm.payer)
    evm.escrow.functions.release(esc).transact({"from": evm.operator})
    assert evm.bal(evm.payer) - payer_before == 4 * WEI
    assert evm.bal(evm.provider) - before == 6 * WEI


def test_stream_payout_only_via_stream_module(evm):
    esc = evm.new_escrow("s1", amount=WEI, stream=True)
    evm.fund(esc)
    assert evm.revert_name(evm.escrow.functions.streamPayout, esc, 1, frm=evm.operator) == "NotAuthorized"


# ------------------------------------------------------------------ registries
def test_verification_registry_blocks_replay(evm):
    op = {"from": evm.operator}
    v = evm.verif.functions
    v.recordVerification(b32("v1"), b32("t1"), b32("x1"), b32("art"), 2).transact(op)
    assert evm.revert_name(v.recordVerification, b32("v1"), b32("t1"), b32("x2"), b32("art2"), 2, frm=evm.operator) == "AlreadyRecorded"
    assert evm.revert_name(v.recordVerification, b32("v2"), b32("t1"), b32("x1"), b32("art3"), 2, frm=evm.operator) == "ProofReplay"  # same task+execution
    assert evm.revert_name(v.recordVerification, b32("v3"), b32("t2"), b32("x9"), b32("art"), 2, frm=evm.operator) == "ProofReplay"  # artifact reused cross-task
    assert evm.revert_name(v.recordVerification, b32("v4"), b32("t3"), b32("x3"), b32("a"), 2, frm=evm.stranger) == "NotOperator"
    v.markDisputed(b32("v1")).transact(op)
    assert evm.revert_name(v.markDisputed, b32("v1"), frm=evm.operator) == "InvalidTransition"


def test_agent_registry(evm):
    op = {"from": evm.operator}
    r = evm.registry.functions
    r.registerAgent(b32("a1"), evm.payer, b32("meta"), 2).transact(op)
    assert evm.revert_name(r.registerAgent, b32("a1"), evm.payer, b32("m"), 2, frm=evm.operator) == "AlreadyRegistered"
    assert evm.revert_name(r.registerAgent, b32("a2"), evm.payer, b32("m"), 2, frm=evm.stranger) == "NotOperator"
    assert r.isActive(b32("a1")).call()
    r.setStatus(b32("a1"), 3).transact(op)
    assert not r.isActive(b32("a1")).call()
    assert evm.revert_name(r.setStatus, b32("zzz"), 2, frm=evm.operator) == "UnknownAgent"


def test_ownership_transfer_two_step(evm):
    e = evm.escrow.functions
    e.transferOwnership(evm.stranger).transact({"from": evm.owner})
    assert evm.escrow.functions.owner().call() == evm.owner
    e.acceptOwnership().transact({"from": evm.stranger})
    assert evm.escrow.functions.owner().call() == evm.stranger


def test_cancel_only_unfunded_by_payer_or_operator(evm):
    id_ = evm.new_escrow()
    assert evm.revert_name(evm.escrow.functions.cancel, id_, frm=evm.stranger) == "NotAuthorized"
    evm.escrow.functions.cancel(id_).transact({"from": evm.payer})
    assert evm.status(id_) == CANCELLED
    assert evm.revert_name(evm.escrow.functions.fund, id_, frm=evm.payer, value=WEI) == "InvalidTransition"  # cannot fund a cancelled escrow
    funded = evm.new_escrow("e2")
    evm.fund(funded)
    assert evm.revert_name(evm.escrow.functions.cancel, funded, frm=evm.payer) == "InvalidTransition"  # funds can never be stranded
    assert evm.bal(evm.escrow.address) == WEI


# ------------------------------------------------------------------ ERC-20 escrows, task association, Cancun target
@pytest.fixture
def token(evm):
    art = solcx.compile_files([str(ROOT / "contracts/test/MockERC20.sol")], output_values=["abi", "bin"], solc_version="0.8.24", evm_version="cancun")
    abi, bytecode = next((v["abi"], "0x" + v["bin"]) for k, v in art.items() if k.endswith(":MockERC20"))
    t = evm.deploy("MockERC20", abi=abi, bytecode=bytecode)
    t.functions.mint(evm.payer, 100 * TOKEN_UNIT).transact({"from": evm.owner})
    return t


def test_erc20_escrow_full_lifecycle(evm, token):
    amount = 25 * TOKEN_UNIT
    id_ = evm.new_escrow("tok1", amount=amount, token=token.address)
    assert evm.escrow.functions.escrowAsset(id_).call() == [token.address, b32("task-tok1")]  # task association + asset recorded
    # no approval -> transferFrom fails, nothing is locked
    assert evm.revert_name(evm.escrow.functions.fund, id_, frm=evm.payer) == "TransferFailed"
    token.functions.approve(evm.escrow.address, amount).transact({"from": evm.payer})
    assert evm.revert_name(evm.escrow.functions.fund, id_, frm=evm.payer, value=1) == "WrongAmount"  # native value with a token escrow
    evm.escrow.functions.fund(id_).transact({"from": evm.payer})
    assert token.functions.balanceOf(evm.escrow.address).call() == amount
    assert token.functions.balanceOf(evm.payer).call() == 75 * TOKEN_UNIT
    evm.to_authorized(id_)
    evm.escrow.functions.release(id_).transact({"from": evm.operator})
    assert token.functions.balanceOf(evm.provider).call() == amount and token.functions.balanceOf(evm.escrow.address).call() == 0
    assert evm.revert_name(evm.escrow.functions.release, id_, frm=evm.operator) == "InvalidTransition"


def test_erc20_refund_and_dispute_return_the_token(evm, token):
    amount = 10 * TOKEN_UNIT
    id_ = evm.new_escrow("tok2", amount=amount, token=token.address, deadline=evm.now() + DAY)
    token.functions.approve(evm.escrow.address, amount).transact({"from": evm.payer})
    evm.escrow.functions.fund(id_).transact({"from": evm.payer})
    evm.warp(DAY + 5)
    evm.escrow.functions.refund(id_).transact({"from": evm.operator})
    assert token.functions.balanceOf(evm.payer).call() == 100 * TOKEN_UNIT

    id2 = evm.new_escrow("tok3", amount=amount, token=token.address)
    token.functions.approve(evm.escrow.address, amount).transact({"from": evm.payer})
    evm.escrow.functions.fund(id2).transact({"from": evm.payer})
    evm.escrow.functions.startTask(id2).transact({"from": evm.operator})
    evm.escrow.functions.openDispute(id2, b32("why")).transact({"from": evm.payer})
    evm.escrow.functions.resolveDispute(id2, 4 * TOKEN_UNIT).transact({"from": evm.owner})
    assert token.functions.balanceOf(evm.provider).call() == 4 * TOKEN_UNIT
    assert token.functions.balanceOf(evm.payer).call() == 96 * TOKEN_UNIT


def test_erc20_rejects_fee_on_transfer_and_false_returning_tokens(evm, token):
    amount = 10 * TOKEN_UNIT
    id_ = evm.new_escrow("tok4", amount=amount, token=token.address)
    token.functions.approve(evm.escrow.address, amount).transact({"from": evm.payer})
    token.functions.setFeeBps(100).transact({"from": evm.owner})  # 1% fee: the escrow would be under-collateralised
    assert evm.revert_name(evm.escrow.functions.fund, id_, frm=evm.payer) == "WrongAmount"
    assert evm.status(id_) == CREATED
    token.functions.setFeeBps(0).transact({"from": evm.owner})
    token.functions.setReturnFalse(True).transact({"from": evm.owner})
    assert evm.revert_name(evm.escrow.functions.fund, id_, frm=evm.payer) == "TransferFailed"
    assert evm.status(id_) == CREATED


def test_escrow_creation_requires_task_and_a_real_token_contract(evm):
    assert evm.revert_name(evm.escrow.functions.createEscrow, b32("x"), b"\x00" * 32, evm.payer, evm.provider, ZERO, WEI, evm.now() + 99, False, frm=evm.operator) == "InvalidArgument"
    eoa = evm.stranger  # an address with no code is not a token
    assert evm.revert_name(evm.escrow.functions.createEscrow, b32("x"), b32("t"), evm.payer, evm.provider, eoa, WEI, evm.now() + 99, False, frm=evm.operator) == "InvalidArgument"


def test_contracts_are_compiled_for_cancun():
    """Avalanche C-Chain supports Cancun; solc >= 0.8.30 would default to Prague, so the target must be explicit."""
    for name in C.CONTRACT_NAMES:
        art = C.load_artifact(name)
        assert art["evmVersion"] == "cancun", name
        assert art["solc"].startswith("0.8.24"), name
    assert 'evm_version = "cancun"' in (ROOT / "contracts" / "foundry.toml").read_text()
