"""Contract ABIs (compiled from contracts/src via scripts/compile_contracts.py) and call encoding."""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from web3 import Web3

ABI_DIR = Path(__file__).parent / "abi"
AGENT_REGISTRY = "AgentRegistry"
ESCROW_MANAGER = "EscrowManager"
PAYMENT_STREAM = "PaymentStream"
VERIFICATION_REGISTRY = "VerificationRegistry"
CONTRACT_NAMES = (AGENT_REGISTRY, ESCROW_MANAGER, PAYMENT_STREAM, VERIFICATION_REGISTRY)

# Events the listener ingests (spec section 12 + lifecycle events needed for reconciliation).
WATCHED_EVENTS: dict[str, tuple[str, ...]] = {
    AGENT_REGISTRY: ("AgentRegistered", "AgentStatusChanged"),
    ESCROW_MANAGER: (
        "EscrowCreated",
        "EscrowFunded",
        "StatusChanged",
        "PaymentReleased",
        "PaymentRefunded",
        "DisputeOpened",
        "DisputeResolved",
        "StreamPayout",
    ),
    PAYMENT_STREAM: ("StreamCreated", "StreamCheckpoint", "StreamStopped"),
    VERIFICATION_REGISTRY: ("VerificationRecorded", "VerificationStatusChanged"),
}


@lru_cache
def load_artifact(name: str) -> dict:
    path = ABI_DIR / f"{name}.json"
    if not path.exists():
        raise FileNotFoundError(f"{path} missing - run `python scripts/compile_contracts.py`")
    return json.loads(path.read_text())


def get_abi(name: str) -> list:
    return load_artifact(name)["abi"]


def get_bytecode(name: str) -> str:
    return load_artifact(name)["bytecode"]


@lru_cache
def _offline_w3() -> Web3:
    return Web3()


ERC20_ABI = [
    {"type": "function", "name": "approve", "stateMutability": "nonpayable", "inputs": [{"name": "spender", "type": "address"}, {"name": "amount", "type": "uint256"}], "outputs": [{"type": "bool"}]},
    {"type": "function", "name": "allowance", "stateMutability": "view", "inputs": [{"name": "owner", "type": "address"}, {"name": "spender", "type": "address"}], "outputs": [{"type": "uint256"}]},
    {"type": "function", "name": "balanceOf", "stateMutability": "view", "inputs": [{"name": "account", "type": "address"}], "outputs": [{"type": "uint256"}]},
    {"type": "function", "name": "decimals", "stateMutability": "view", "inputs": [], "outputs": [{"type": "uint8"}]},
    {"type": "function", "name": "symbol", "stateMutability": "view", "inputs": [], "outputs": [{"type": "string"}]},
]


def encode_erc20_approve(spender: str, amount: int) -> str:
    return _offline_w3().eth.contract(abi=ERC20_ABI).encode_abi("approve", args=[spender, amount])


def encode_call(contract_name: str, function: str, args: list) -> str:
    """ABI-encode calldata (used to hand frontend wallets a ready-to-sign transaction request)."""
    c = _offline_w3().eth.contract(abi=get_abi(contract_name))
    return c.encode_abi(function, args=args)
