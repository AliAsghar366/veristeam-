"""Deploy the VeriStream contracts to Avalanche (Fuji by default) and record the result.

Everything comes from the environment (see .env.example); nothing is hard-coded to a network:

    export CHAIN_ID=43113 CHAIN_RPC_URL=https://api.avax-test.network/ext/bc/C/rpc EXPLORER_URL=https://explorer-test.avax.network/c-chain
    export DEPLOYER_PRIVATE_KEY=0x...        # funded TESTNET key (faucet AVAX); never commit it
    export OPERATOR_ADDRESS=0x...            # address of the backend's operator key
    export ARBITER_ADDRESS=0x...             # optional dispute arbiter (defaults to the deployer)
    python scripts/deploy_contracts.py --dry-run   # preflight: network, balance, gas estimate (no transaction sent)
    python scripts/deploy_contracts.py             # deploy, wait for receipts, verify, write deployments/<chain id>.json

Contracts are compiled for the Cancun EVM (see scripts/compile_contracts.py). The deployer becomes `owner`; move ownership to a
multisig before any shared use. Testnet assets only: faucet tokens have no value.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from web3 import HTTPProvider, Web3  # noqa: E402

from app.blockchain import contracts as C  # noqa: E402
from app.core.config import get_settings  # noqa: E402

ORDER = [C.ESCROW_MANAGER, C.PAYMENT_STREAM, C.VERIFICATION_REGISTRY, C.AGENT_REGISTRY]


class DeployError(RuntimeError):
    pass


def _send(w3: Web3, deployer, fn_or_tx):
    """Sign locally with an eth_account key, or use an unlocked dev-node address (tests)."""
    if isinstance(deployer, str):
        return fn_or_tx.transact({"from": deployer})
    tx = fn_or_tx.build_transaction({"from": deployer.address, "nonce": w3.eth.get_transaction_count(deployer.address), "chainId": w3.eth.chain_id})
    return w3.eth.send_raw_transaction(deployer.sign_transaction(tx).raw_transaction)


def _ctor(w3: Web3, name: str, args: list):
    return w3.eth.contract(abi=C.get_abi(name), bytecode=C.get_bytecode(name)).constructor(*args)


def preflight(w3: Web3, owner: str, expected_chain_id: int, operator: str, dispute_window: int) -> dict:
    """Read-only checks. Raises DeployError on anything that would make a deployment fail or land on the wrong chain."""
    chain_id = w3.eth.chain_id
    if chain_id != expected_chain_id:
        raise DeployError(f"RPC reports chain id {chain_id}, expected {expected_chain_id}. Refusing to deploy.")
    for n in ORDER:
        art = C.load_artifact(n)
        if art.get("evmVersion") != "cancun":
            raise DeployError(f"{n} was not compiled for Cancun (got {art.get('evmVersion')!r}). Run scripts/compile_contracts.py.")
    placeholder = "0x" + "11" * 20  # PaymentStream's constructor needs an escrow address; only for estimation
    gas = 0
    for name, args in [(C.ESCROW_MANAGER, [owner, operator, dispute_window]), (C.PAYMENT_STREAM, [owner, operator, placeholder]),
                       (C.VERIFICATION_REGISTRY, [owner, operator]), (C.AGENT_REGISTRY, [owner, operator])]:
        gas += _ctor(w3, name, args).estimate_gas({"from": owner, "maxFeePerGas": 0, "maxPriorityFeePerGas": 0})
    gas += 120_000  # setStreamModule / setArbiter calls
    price = max(w3.eth.gas_price, 25 * 10**9)  # Fuji fees can be far below this today; budget for the customary 25 nAVAX so a fee spike cannot strand a deployment
    return {"chain_id": chain_id, "block": w3.eth.block_number, "balance_wei": w3.eth.get_balance(owner), "gas_units": gas, "gas_price_wei": price, "cost_wei": int(gas * price * 1.2)}


def deploy_all(w3: Web3, deployer, operator: str, arbiter: str | None = None, dispute_window: int = 86400, *, explorer: str = "") -> dict:
    """`deployer` is an eth_account LocalAccount, or an unlocked node address (dev nodes / tests). Returns the deployment record."""
    owner = deployer if isinstance(deployer, str) else deployer.address
    record: dict = {
        "chain_id": w3.eth.chain_id, "deployer": owner, "operator": operator, "arbiter": arbiter or owner, "dispute_window_seconds": dispute_window,
        "compiler": {n: {"solc": C.load_artifact(n).get("solc"), "evmVersion": C.load_artifact(n).get("evmVersion")} for n in ORDER},
        "deployed_at": int(time.time()), "contracts": {}, "transactions": {},
    }

    def tx_url(h: str) -> str:
        return f"{explorer}/tx/{h}" if explorer else ""

    def deploy(name: str, args: list) -> str:
        h = _send(w3, deployer, _ctor(w3, name, args))
        r = w3.eth.wait_for_transaction_receipt(h, timeout=240)
        if r["status"] != 1:
            raise DeployError(f"{name} deployment reverted: {h.hex()}")
        txh = "0x" + h.hex().removeprefix("0x")
        record["contracts"][name] = {"address": r["contractAddress"], "deployment_tx": txh, "block": r["blockNumber"], "explorer": f"{explorer}/address/{r['contractAddress']}" if explorer else "", "deployment_tx_explorer": tx_url(txh)}
        print(f"deployed {name:22s} {r['contractAddress']}  tx {txh}")
        return r["contractAddress"]

    escrow = deploy(C.ESCROW_MANAGER, [owner, operator, dispute_window])
    stream = deploy(C.PAYMENT_STREAM, [owner, operator, escrow])
    deploy(C.VERIFICATION_REGISTRY, [owner, operator])
    deploy(C.AGENT_REGISTRY, [owner, operator])

    esc = w3.eth.contract(address=escrow, abi=C.get_abi(C.ESCROW_MANAGER))
    for label, fn in [("setStreamModule", esc.functions.setStreamModule(stream))] + ([("setArbiter", esc.functions.setArbiter(arbiter))] if arbiter and arbiter != owner else []):
        h = _send(w3, deployer, fn)
        r = w3.eth.wait_for_transaction_receipt(h, timeout=240)
        if r["status"] != 1:
            raise DeployError(f"{label} reverted")
        record["transactions"][label] = {"tx": "0x" + h.hex().removeprefix("0x"), "block": r["blockNumber"]}
    record["verification"] = verify(w3, record)
    return record


def verify(w3: Web3, record: dict) -> dict:
    """Read the deployed state back from the chain. Never trust the deployment transaction alone."""
    checks = {}
    esc = w3.eth.contract(address=record["contracts"][C.ESCROW_MANAGER]["address"], abi=C.get_abi(C.ESCROW_MANAGER))
    stream = w3.eth.contract(address=record["contracts"][C.PAYMENT_STREAM]["address"], abi=C.get_abi(C.PAYMENT_STREAM))
    for name, c in record["contracts"].items():
        checks[f"{name}.has_code"] = len(w3.eth.get_code(c["address"])) > 0
    checks["escrow.owner == deployer"] = esc.functions.owner().call() == record["deployer"]
    checks["escrow.operator enabled"] = esc.functions.operators(record["operator"]).call() is True
    checks["escrow.arbiter"] = esc.functions.arbiter().call() == record["arbiter"]
    checks["escrow.streamModule == PaymentStream"] = esc.functions.streamModule().call() == record["contracts"][C.PAYMENT_STREAM]["address"]
    checks["escrow.disputeWindow"] = esc.functions.disputeWindow().call() == record["dispute_window_seconds"]
    checks["stream.escrow == EscrowManager"] = stream.functions.escrow().call() == record["contracts"][C.ESCROW_MANAGER]["address"]
    checks["escrow not paused"] = esc.functions.paused().call() is False
    bad = [k for k, v in checks.items() if not v]
    if bad:
        raise DeployError(f"post-deployment verification failed: {bad}")
    return checks


def write_record(record: dict, directory: str | Path) -> Path:
    d = Path(directory)
    d.mkdir(parents=True, exist_ok=True)
    path = d / f"{record['chain_id']}.json"
    path.write_text(json.dumps(record, indent=2) + "\n")
    return path


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="preflight only: no transaction is sent")
    ap.add_argument("--skip-tests", action="store_true", help="do NOT run the contract test suite first (not recommended)")
    args = ap.parse_args()
    s = get_settings()
    w3 = Web3(HTTPProvider(s.chain_rpc_url, request_kwargs={"timeout": 30}))
    key, op = os.environ.get("DEPLOYER_PRIVATE_KEY"), os.environ.get("OPERATOR_ADDRESS")
    if not op:
        sys.exit("OPERATOR_ADDRESS is required")
    operator = Web3.to_checksum_address(op)
    arbiter = Web3.to_checksum_address(os.environ["ARBITER_ADDRESS"]) if os.environ.get("ARBITER_ADDRESS") else None
    window = int(os.environ.get("DISPUTE_WINDOW_SECONDS", str(s.dispute_window_seconds)))
    deployer = w3.eth.account.from_key(key) if key else None
    owner = deployer.address if deployer else os.environ.get("DEPLOYER_ADDRESS")
    if not owner:
        sys.exit("Set DEPLOYER_PRIVATE_KEY (or DEPLOYER_ADDRESS with --dry-run)")
    pf = preflight(w3, Web3.to_checksum_address(owner), s.chain_id, operator, window)
    sym = s.native_currency
    print(f"network {s.chain_name} (chain {pf['chain_id']}) block {pf['block']}")
    print(f"deployer {owner} balance {Web3.from_wei(pf['balance_wei'], 'ether')} {sym}")
    print(f"estimated gas {pf['gas_units']:,} @ {Web3.from_wei(pf['gas_price_wei'], 'gwei')} gwei ~ {Web3.from_wei(pf['cost_wei'], 'ether')} {sym} budgeted at >= 25 gwei with 20% margin")
    if args.dry_run:
        print("dry run: nothing sent" + ("" if pf["balance_wei"] >= pf["cost_wei"] else f". Balance is too low: fund the deployer from the faucet first."))
        return
    if deployer is None:
        sys.exit("DEPLOYER_PRIVATE_KEY is required to deploy")
    if not args.skip_tests:
        import subprocess

        print("running contract tests before deployment ...")
        if subprocess.run([sys.executable, "-m", "pytest", "tests/contracts", "-q", "-x", "-p", "no:cacheprovider"], cwd=ROOT).returncode != 0:
            sys.exit("Contract tests failed: refusing to deploy.")
    if pf["balance_wei"] < pf["cost_wei"]:
        sys.exit(f"Insufficient {sym}: need about {Web3.from_wei(pf['cost_wei'], 'ether')}. Use the testnet faucet (see documentation/AVALANCHE_FUJI.md).")
    record = deploy_all(w3, deployer, operator, arbiter, window, explorer=s.explorer_url.rstrip("/"))
    path = write_record(record, s.deployments_dir)
    print(f"\nwrote {path}\n\n# --- add to .env ---\nCHAIN_MODE=web3")
    for env, name in [("ESCROW_MANAGER_ADDRESS", C.ESCROW_MANAGER), ("PAYMENT_STREAM_ADDRESS", C.PAYMENT_STREAM), ("VERIFICATION_REGISTRY_ADDRESS", C.VERIFICATION_REGISTRY), ("AGENT_REGISTRY_ADDRESS", C.AGENT_REGISTRY)]:
        print(f"{env}={record['contracts'][name]['address']}")
    print(f"CHAIN_START_BLOCK={min(c['block'] for c in record['contracts'].values())}")
    print("\nExplorer:")
    for name, c in record["contracts"].items():
        print(f"  {name}: {c['explorer']}\n    deployment tx: {c['deployment_tx_explorer']}")


if __name__ == "__main__":
    main()
