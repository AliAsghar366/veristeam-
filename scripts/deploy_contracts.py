"""Deploy the VeriStream contracts (Base Sepolia by default) and print the .env block.

    export CHAIN_RPC_URL=https://sepolia.base.org
    export DEPLOYER_PRIVATE_KEY=0x...        # funded TESTNET key; never commit it
    export OPERATOR_ADDRESS=0x...            # address of the backend's operator key (OPERATOR_PRIVATE_KEY)
    export ARBITER_ADDRESS=0x...             # optional dispute arbiter (defaults to the deployer)
    python scripts/deploy_contracts.py

The deployer becomes `owner` (pause / role admin). Rotate ownership to a multisig before any real value.
Testnet assets only for the hackathon prototype.
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from web3 import HTTPProvider, Web3  # noqa: E402

from app.blockchain import contracts as C  # noqa: E402


def deploy_all(w3: Web3, deployer, operator: str, arbiter: str | None = None, dispute_window: int = 86400) -> dict[str, str]:
    """`deployer` is an eth_account LocalAccount, or an unlocked node address (dev nodes / tests)."""
    owner = deployer if isinstance(deployer, str) else deployer.address

    def deploy(name: str, *args) -> str:
        ctor = w3.eth.contract(abi=C.get_abi(name), bytecode=C.get_bytecode(name)).constructor(*args)
        tx_hash = _send(w3, deployer, ctor)
        receipt = w3.eth.wait_for_transaction_receipt(tx_hash, timeout=180)
        assert receipt["status"] == 1, f"{name} deployment failed"
        print(f"deployed {name:22s} {receipt['contractAddress']}")
        return receipt["contractAddress"]

    escrow = deploy(C.ESCROW_MANAGER, owner, operator, dispute_window)
    stream = deploy(C.PAYMENT_STREAM, owner, operator, escrow)
    verification = deploy(C.VERIFICATION_REGISTRY, owner, operator)
    registry = deploy(C.AGENT_REGISTRY, owner, operator)

    esc = w3.eth.contract(address=escrow, abi=C.get_abi(C.ESCROW_MANAGER))
    w3.eth.wait_for_transaction_receipt(_send(w3, deployer, esc.functions.setStreamModule(stream)))
    if arbiter and arbiter != owner:
        w3.eth.wait_for_transaction_receipt(_send(w3, deployer, esc.functions.setArbiter(arbiter)))
    return {
        "ESCROW_MANAGER_ADDRESS": escrow,
        "PAYMENT_STREAM_ADDRESS": stream,
        "VERIFICATION_REGISTRY_ADDRESS": verification,
        "AGENT_REGISTRY_ADDRESS": registry,
    }


def _send(w3: Web3, deployer, fn):
    if isinstance(deployer, str):
        return fn.transact({"from": deployer})
    tx = fn.build_transaction({"from": deployer.address, "nonce": w3.eth.get_transaction_count(deployer.address), "chainId": w3.eth.chain_id})
    return w3.eth.send_raw_transaction(deployer.sign_transaction(tx).raw_transaction)


def main() -> None:
    rpc = os.environ.get("CHAIN_RPC_URL", "https://sepolia.base.org")
    key = os.environ.get("DEPLOYER_PRIVATE_KEY")
    operator = os.environ.get("OPERATOR_ADDRESS")
    if not key or not operator:
        sys.exit("DEPLOYER_PRIVATE_KEY and OPERATOR_ADDRESS are required")
    w3 = Web3(HTTPProvider(rpc))
    deployer = w3.eth.account.from_key(key)
    addrs = deploy_all(
        w3, deployer, Web3.to_checksum_address(operator),
        Web3.to_checksum_address(os.environ["ARBITER_ADDRESS"]) if os.environ.get("ARBITER_ADDRESS") else None,
        int(os.environ.get("DISPUTE_WINDOW_SECONDS", "86400")),
    )
    print("\n# --- add to .env ---")
    print(f"CHAIN_MODE=web3\nCHAIN_ID={w3.eth.chain_id}\nCHAIN_RPC_URL={rpc}")
    for k, v in addrs.items():
        print(f"{k}={v}")


if __name__ == "__main__":
    main()
