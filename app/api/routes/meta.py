import json
from pathlib import Path

from fastapi import APIRouter

from app import demo
from app.blockchain import contracts as C
from app.blockchain.client import get_chain_client
from app.core.config import get_settings

router = APIRouter(prefix="/meta", tags=["Meta"])

FAUCETS = {
    "native": "https://core.app/tools/testnet-faucet/?subnet=c&token=c",
    "usdc": "https://faucet.circle.com",
}


def load_deployment(chain_id: int) -> dict | None:
    """Deployment record written by scripts/deploy_contracts.py (addresses, transaction hashes, blocks)."""
    path = Path(get_settings().deployments_dir) / f"{chain_id}.json"
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return None


@router.get("", summary="Network, token and contract information (public)")
def meta():
    s = get_settings()
    try:
        contracts = {n: get_chain_client().contract_address(n) for n in C.CONTRACT_NAMES}
    except RuntimeError:  # web3 mode but contract addresses are not configured yet (nothing deployed)
        contracts = {}
    explorer = s.explorer_url.rstrip("/")
    name = s.chain_name + (" (simulated)" if s.chain_mode == "mock" else "")
    return {
        "chain_mode": s.chain_mode,
        "chain_id": s.chain_id,
        "chain_id_hex": hex(s.chain_id),
        "chain_name": name,
        "is_testnet": s.is_testnet,
        "rpc_url": s.chain_rpc_url,
        "explorer_url": explorer,
        "explorer_tx_url": f"{explorer}/tx/",
        "explorer_address_url": f"{explorer}/address/",
        "currency": s.native_currency,
        "native_currency": {"symbol": s.native_currency, "decimals": s.native_decimals},
        "tokens": [{"symbol": k, "address": v["address"], "decimals": int(v["decimals"])} for k, v in s.erc20_tokens.items()],
        "faucets": {"native": FAUCETS["native"], "usdc": FAUCETS["usdc"], "note": "Faucet assets are testnet tokens with no real value."},
        "contracts": contracts,
        "contracts_configured": bool(contracts),
        "deployment": load_deployment(s.chain_id) if s.chain_mode == "web3" else None,
        # Demo sign-ins for testers; empty unless DEMO_ACCOUNTS=true on the simulated chain (see app/demo.py)
        "demo_accounts": demo.public_accounts() if s.demo_accounts else [],
    }
