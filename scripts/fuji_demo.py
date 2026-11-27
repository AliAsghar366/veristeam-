"""Run the required on-chain demonstration with REAL transactions (Fuji by default) and print explorer links.

    export OPERATOR_PRIVATE_KEY=0x...   # backend operator (needs a little AVAX for gas)
    export PAYER_PRIVATE_KEY=0x...      # funded with faucet AVAX (amount + gas)  [and faucet USDC for --token USDC]
    export PROVIDER_ADDRESS=0x...       # recipient
    python scripts/fuji_demo.py [--amount 0.001] [--token USDC]

Steps: create escrow (bound to a task id) -> payer funds -> funds locked in the contract -> work started/submitted ->
verification approved (operator) -> settlement authorized -> release -> recipient balance verified. Every step waits for its
receipt and reads state back from the chain; a revert aborts with the transaction hash. Nothing is simulated.
"""
from __future__ import annotations

import argparse
import os
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from eth_utils import keccak  # noqa: E402
from web3 import HTTPProvider, Web3  # noqa: E402

from app.blockchain import contracts as C  # noqa: E402
from app.core.config import get_settings  # noqa: E402

ZERO = "0x" + "00" * 20
STATUS = ["NONE", "CREATED", "FUNDED", "TASK_IN_PROGRESS", "AWAITING_VERIFICATION", "VERIFIED", "SETTLEMENT_AUTHORIZED", "RELEASED", "REJECTED", "DISPUTED", "RESOLUTION", "REFUNDED", "CANCELLED"]


def run_demo(w3: Web3, escrow_address: str, operator, payer, provider: str, amount: int, *, token: str | None = None, explorer: str = "", log=print) -> dict:
    esc = w3.eth.contract(address=escrow_address, abi=C.get_abi(C.ESCROW_MANAGER))
    erc20 = w3.eth.contract(address=token, abi=C.ERC20_ABI) if token else None
    steps: list[dict] = []

    def send(label: str, signer, fn, value: int = 0) -> dict:
        tx = fn.build_transaction({"from": signer.address, "nonce": w3.eth.get_transaction_count(signer.address), "chainId": w3.eth.chain_id, "value": value})
        h = w3.eth.send_raw_transaction(signer.sign_transaction(tx).raw_transaction)
        txh = "0x" + h.hex().removeprefix("0x")
        log(f"  submitted {label}: {txh}")
        r = w3.eth.wait_for_transaction_receipt(h, timeout=240)
        if r["status"] != 1:
            raise RuntimeError(f"{label} REVERTED: {txh} {explorer + '/tx/' + txh if explorer else ''}")
        steps.append({"step": label, "tx": txh, "block": r["blockNumber"], "explorer": f"{explorer}/tx/{txh}" if explorer else ""})
        log(f"  confirmed in block {r['blockNumber']}" + (f"  {explorer}/tx/{txh}" if explorer else ""))
        return r

    def status(eid) -> str:
        return STATUS[esc.functions.statusOf(eid).call()]

    task_id = keccak(text=f"demo-task-{time.time()}")
    eid = keccak(text=f"demo-escrow-{time.time()}")
    bal = (lambda a: erc20.functions.balanceOf(a).call()) if erc20 else (lambda a: w3.eth.get_balance(a))
    provider_before, vault_before = bal(provider), bal(escrow_address)

    log("1. create escrow (associated with a task id)")
    send("createEscrow", operator, esc.functions.createEscrow(eid, task_id, payer.address, provider, token or ZERO, amount, int(time.time()) + 7200, False))
    assert status(eid) == "CREATED"
    if erc20:
        log("2a. payer approves the escrow contract for the token amount")
        send("approve", payer, erc20.functions.approve(escrow_address, amount))
    log("2. payer funds the escrow with real assets")
    send("fund", payer, esc.functions.fund(eid), value=0 if erc20 else amount)
    assert status(eid) == "FUNDED"
    assert bal(escrow_address) - vault_before == amount, "funds are not locked in the contract"
    log(f"3. funds locked in the contract: +{amount} base units at {escrow_address}")
    log("4. task started and work submitted")
    send("startTask", operator, esc.functions.startTask(eid))
    send("submitWork", operator, esc.functions.submitWork(eid, keccak(text="deliverable")))
    log("5. authorized verification approves release")
    send("recordVerification", operator, esc.functions.recordVerification(eid, True))
    send("authorizeSettlement", operator, esc.functions.authorizeSettlement(eid))
    log("6. release to the recipient")
    send("release", operator, esc.functions.release(eid))
    assert status(eid) == "RELEASED"
    gained, vault_after = bal(provider) - provider_before, bal(escrow_address)
    assert gained == amount, f"recipient received {gained}, expected {amount}"
    assert vault_after == vault_before, "escrow still holds funds"
    log(f"7. recipient received {gained} base units; contract balance back to {vault_after}")
    return {"escrow_id": "0x" + eid.hex(), "task_id": "0x" + task_id.hex(), "steps": steps, "recipient_gained": gained}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--amount", default="0.001", help="decimal amount in the asset's own units")
    ap.add_argument("--token", default=None, help="ERC-20 symbol from ERC20_TOKENS (e.g. USDC); omit for native AVAX")
    args = ap.parse_args()
    s = get_settings()
    w3 = Web3(HTTPProvider(s.chain_rpc_url, request_kwargs={"timeout": 30}))
    if w3.eth.chain_id != s.chain_id:
        sys.exit(f"RPC chain id {w3.eth.chain_id} != configured {s.chain_id}")
    rec_path = Path(s.deployments_dir) / f"{s.chain_id}.json"
    if not rec_path.exists():
        sys.exit(f"No deployment record at {rec_path}. Run scripts/deploy_contracts.py first.")
    import json

    record = json.loads(rec_path.read_text())
    try:
        op, pay = w3.eth.account.from_key(os.environ["OPERATOR_PRIVATE_KEY"]), w3.eth.account.from_key(os.environ["PAYER_PRIVATE_KEY"])
        provider = Web3.to_checksum_address(os.environ["PROVIDER_ADDRESS"])
    except KeyError as e:
        sys.exit(f"Missing environment variable {e}")
    token, decimals = None, s.native_decimals
    if args.token:
        t = s.erc20_tokens[args.token]
        token, decimals = Web3.to_checksum_address(t["address"]), int(t["decimals"])
    from decimal import Decimal

    amount = int(Decimal(args.amount) * 10**decimals)
    sym = args.token or s.native_currency
    print(f"{s.chain_name}: demonstrating a {args.amount} {sym} escrow (testnet faucet assets, no real value)")
    print(f"contract {record['contracts'][C.ESCROW_MANAGER]['address']}\n  {record['contracts'][C.ESCROW_MANAGER]['explorer']}")
    run_demo(w3, record["contracts"][C.ESCROW_MANAGER]["address"], op, pay, provider, amount, token=token, explorer=s.explorer_url.rstrip("/"))


if __name__ == "__main__":
    main()
