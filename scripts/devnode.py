"""Local EVM development chain (Hardhat node) + deployed contracts + the backend in real web3 mode, for end-to-end tests.

This is NOT Avalanche Fuji and never pretends to be: it mirrors Fuji's chain id (43113) and EVM target (Cancun) so the wallet,
receipt, approval, rejection and event-indexing code paths run for real, without needing funded testnet keys.

    (cd devchain && npm install)
    python scripts/devnode.py --port 8545 --api-port 8001 --deploy-dir /tmp/vs-deploy
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

import solcx  # noqa: E402
from eth_account import Account  # noqa: E402
from eth_utils import keccak  # noqa: E402
from web3 import HTTPProvider, Web3  # noqa: E402

DEV_KEY_COUNT = 8


def dev_key(i: int) -> str:
    """Deterministic, PUBLIC test keys (index 0 = backend operator, 1 = arbiter). Worthless outside this local node."""
    return "0x" + keccak(text=f"veristream-dev-key-{i}").hex()


def start_chain(port: int) -> subprocess.Popen:
    env = {**os.environ, "HARDHAT_DISABLE_TELEMETRY_PROMPT": "true"}
    proc = subprocess.Popen(["npx", "hardhat", "node", "--port", str(port)], cwd=ROOT / "devchain", env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    w3 = Web3(HTTPProvider(f"http://127.0.0.1:{port}"))
    for _ in range(120):
        try:
            if w3.is_connected():
                return proc
        except Exception:
            pass
        time.sleep(0.5)
    proc.terminate()
    raise RuntimeError("local chain did not start")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8545)
    ap.add_argument("--api-port", type=int, default=0, help="also deploy the contracts and start the backend API on this port")
    ap.add_argument("--deploy-dir", default="/tmp/vs-devnode-deploy")
    args = ap.parse_args()

    chain = start_chain(args.port)
    w3 = Web3(HTTPProvider(f"http://127.0.0.1:{args.port}"))
    print(f"devnode: chain id {w3.eth.chain_id} at http://127.0.0.1:{args.port}", flush=True)
    try:
        deployer = w3.eth.accounts[0]  # unlocked, funded by Hardhat
        keys = [Account.from_key(dev_key(i)) for i in range(DEV_KEY_COUNT)]
        for k in keys:
            w3.eth.send_transaction({"from": deployer, "to": k.address, "value": 1000 * 10**18})
        if not args.api_port:
            chain.wait()
            return

        import deploy_contracts as D
        from app.blockchain import contracts as C

        rec = D.deploy_all(w3, deployer, keys[0].address, keys[1].address, 86400, explorer="http://localhost:9999")
        D.write_record(rec, args.deploy_dir)
        art = solcx.compile_files([str(ROOT / "contracts/test/MockERC20.sol")], output_values=["abi", "bin"], solc_version="0.8.24", evm_version="cancun")
        abi, code = next((v["abi"], "0x" + v["bin"]) for k, v in art.items() if k.endswith(":MockERC20"))
        tok = w3.eth.wait_for_transaction_receipt(w3.eth.contract(abi=abi, bytecode=code).constructor().transact({"from": deployer}))["contractAddress"]
        env = {
            **os.environ,
            "APP_ENV": "test", "CHAIN_MODE": "web3", "CHAIN_ID": str(w3.eth.chain_id), "CHAIN_NAME": "Local EVM dev node (not Avalanche)", "CHAIN_RPC_URL": f"http://127.0.0.1:{args.port}",
            "EXPLORER_URL": "http://localhost:9999", "NATIVE_CURRENCY": "AVAX", "IS_TESTNET": "true", "CHAIN_CONFIRMATIONS": "1", "CHAIN_AUTO_SYNC": "true",
            "ERC20_TOKENS": json.dumps({"USDC": {"address": tok, "decimals": 6}}), "DEPLOYMENTS_DIR": args.deploy_dir,
            "OPERATOR_PRIVATE_KEY": dev_key(0), "ARBITER_PRIVATE_KEY": dev_key(1),
            "ESCROW_MANAGER_ADDRESS": rec["contracts"][C.ESCROW_MANAGER]["address"], "PAYMENT_STREAM_ADDRESS": rec["contracts"][C.PAYMENT_STREAM]["address"],
            "VERIFICATION_REGISTRY_ADDRESS": rec["contracts"][C.VERIFICATION_REGISTRY]["address"], "AGENT_REGISTRY_ADDRESS": rec["contracts"][C.AGENT_REGISTRY]["address"],
            "RATE_LIMIT_ENABLED": "false", "JWT_SECRET": "devnode-secret-devnode-secret-devnode-secret-1", "CORS_ORIGINS": '["http://localhost:3001"]',
            "DATABASE_URL": f"sqlite:///{args.deploy_dir}/api.db",
        }
        Path(args.deploy_dir, "api.db").unlink(missing_ok=True)
        subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], cwd=ROOT, env=env, check=True, stdout=subprocess.DEVNULL)
        print("backend starting (real web3 mode against the local node)", flush=True)
        api = subprocess.Popen([sys.executable, "-m", "uvicorn", "app.main:app", "--port", str(args.api_port)], cwd=ROOT, env=env)
        try:
            api.wait()
        finally:
            api.terminate()
    finally:
        chain.terminate()


if __name__ == "__main__":
    main()
