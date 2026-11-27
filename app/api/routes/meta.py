from fastapi import APIRouter

from app.blockchain import contracts as C
from app.blockchain.client import get_chain_client
from app.core.config import get_settings

router = APIRouter(prefix="/meta", tags=["Meta"])

_EXPLORERS = {84532: ("Base Sepolia", "https://sepolia.basescan.org/tx/"), 8453: ("Base", "https://basescan.org/tx/")}


@router.get("", summary="Network and contract information (public)")
def meta():
    s = get_settings()
    client = get_chain_client()
    name, explorer = _EXPLORERS.get(s.chain_id, (f"Chain {s.chain_id}", ""))
    if s.chain_mode == "mock":
        name = f"{name} (simulated)"
    return {
        "chain_mode": s.chain_mode, "chain_id": s.chain_id, "chain_name": name, "explorer_tx_url": explorer,
        "currency": "ETH", "contracts": {n: client.contract_address(n) for n in C.CONTRACT_NAMES},
    }
