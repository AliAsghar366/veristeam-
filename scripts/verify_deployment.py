"""Read-only verification of a recorded deployment against the live chain.

    python scripts/verify_deployment.py            # uses CHAIN_RPC_URL / CHAIN_ID and deployments/<chain id>.json

Exits non-zero unless every contract has code and the on-chain configuration matches the record.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

from web3 import HTTPProvider, Web3  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from deploy_contracts import DeployError, verify  # noqa: E402


def main() -> int:
    s = get_settings()
    path = Path(s.deployments_dir) / f"{s.chain_id}.json"
    if not path.exists():
        print(f"No deployment record at {path}. Nothing has been deployed to chain {s.chain_id} from this repository.")
        return 2
    record = json.loads(path.read_text())
    w3 = Web3(HTTPProvider(s.chain_rpc_url))
    if w3.eth.chain_id != record["chain_id"]:
        print(f"RPC chain id {w3.eth.chain_id} != record {record['chain_id']}")
        return 1
    for name, c in record["contracts"].items():
        rcpt = w3.eth.get_transaction_receipt(c["deployment_tx"])
        ok = rcpt["status"] == 1 and rcpt["contractAddress"] == c["address"]
        print(f"{'OK ' if ok else 'BAD'} {name:22s} {c['address']}\n      deployment tx {c['deployment_tx']} block {rcpt['blockNumber']}\n      {c['deployment_tx_explorer']}")
        if not ok:
            return 1
    try:
        checks = verify(w3, record)
    except DeployError as exc:
        print(exc)
        return 1
    for k, v in checks.items():
        print(f"OK  {k}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
