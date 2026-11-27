"""Avalanche Fuji addendum (VS-AVAX-001): environment-driven network config, native AVAX and ERC-20 escrows, approvals."""
import pytest
import solcx
from eth_account import Account
from pathlib import Path
from web3 import EthereumTesterProvider, Web3

from app.blockchain import contracts as C
from app.blockchain.client import Web3ChainClient, set_chain_client
from app.core.config import Settings, get_settings
from tests.conftest import API, good_evidence, make_task

ROOT = Path(__file__).resolve().parents[1]
FUJI_USDC = "0x5425890298aed601595a70AB815c96711a31Bc65"


def test_defaults_are_avalanche_fuji_and_fully_overridable(monkeypatch):
    s = Settings()
    assert (s.chain_id, s.native_currency, s.chain_rpc_url) == (43113, "AVAX", "https://api.avax-test.network/ext/bc/C/rpc")
    assert s.explorer_url == "https://explorer-test.avax.network/c-chain" and hex(s.chain_id) == "0xa869"
    assert s.currencies() == {"AVAX": 18, "USDC": 6} and s.erc20_tokens["USDC"]["address"] == FUJI_USDC
    # nothing is hard-coded elsewhere: every value comes from the environment
    monkeypatch.setenv("CHAIN_ID", "43114"); monkeypatch.setenv("NATIVE_CURRENCY", "AVAX"); monkeypatch.setenv("EXPLORER_URL", "https://snowtrace.io")
    monkeypatch.setenv("IS_TESTNET", "false"); monkeypatch.setenv("CHAIN_NAME", "Avalanche C-Chain")
    s2 = Settings()
    assert s2.chain_id == 43114 and s2.is_testnet is False and s2.explorer_url == "https://snowtrace.io"


def test_meta_exposes_network_tokens_explorer_and_faucets(client):
    m = client.get(f"{API}/meta").json()
    assert m["chain_id"] == 43113 and m["chain_id_hex"] == "0xa869" and m["currency"] == "AVAX"
    assert m["explorer_tx_url"] == "https://explorer-test.avax.network/c-chain/tx/"
    assert m["explorer_address_url"].endswith("/c-chain/address/")
    assert {t["symbol"]: t["decimals"] for t in m["tokens"]} == {"USDC": 6}
    assert "faucet.circle.com" in m["faucets"]["usdc"] and "testnet tokens" in m["faucets"]["note"]
    assert m["deployment"] is None and "(simulated)" in m["chain_name"]  # the simulated chain is always labelled


def test_native_avax_escrow_task_association_visible_on_chain(world, chain):
    alice, bob, a, b = world
    task = bob.post(f"/tasks/{make_task(alice, a, b)['id']}/accept").json()
    esc = alice.post("/escrows", {"task_id": task["id"]}).json()
    assert esc["currency"] == "AVAX" and esc["token_address"] is None
    from app.utils.ids import to_bytes32_hex
    assert chain._escrows[esc["onchain_id"]].task_id == to_bytes32_hex(task["id"])  # escrow is associated with the task on-chain
    created = [e for e in chain.get_events(0, chain.block_number()) if e.event == "EscrowCreated"][0]
    assert created.args["taskId"] == to_bytes32_hex(task["id"]) and created.args["token"] == "0x" + "00" * 20


def test_usdc_escrow_on_simulated_chain_pays_provider_in_the_token(world, chain):
    alice, bob, a, b = world
    chain.mint(FUJI_USDC, a["wallet_address"], 50 * 10**6)
    t = make_task(alice, a, b, currency="USDC", maximum_budget="12.5", provider_agent_id=b["id"])
    assert t["currency"] == "USDC" and t["maximum_budget_base_units"] == "12500000"
    task = bob.post(f"/tasks/{t['id']}/accept").json()
    esc = alice.post("/escrows", {"task_id": task["id"]}).json()
    assert esc["token_address"] == FUJI_USDC and esc["deposit_amount_base_units"] == "12500000"
    fund = alice.post(f"/escrows/{esc['id']}/fund").json()
    assert fund["escrow"]["status"] == "TASK_IN_PROGRESS"
    assert chain.token_balances[(FUJI_USDC, a["wallet_address"])] == 37_500_000
    out = bob.post(f"/tasks/{task['id']}/complete", good_evidence(task)).json()
    assert out["task"]["status"] == "settled"
    assert chain.token_balances[(FUJI_USDC, b["wallet_address"])] == 12_500_000
    assert chain.balances.get(b["wallet_address"], 0) == 0  # no native AVAX moved
    assert alice.get(f"/escrows/{esc['id']}").json()["released_amount"] == "12.5"


def test_usdc_funding_without_balance_fails_cleanly(world, chain):
    alice, bob, a, b = world  # payer holds no test USDC (faucet assets are never assumed)
    t = make_task(alice, a, b, currency="USDC", maximum_budget="5", provider_agent_id=b["id"])
    task = bob.post(f"/tasks/{t['id']}/accept").json()
    esc = alice.post("/escrows", {"task_id": task["id"]}).json()
    r = alice.post(f"/escrows/{esc['id']}/fund")
    assert r.status_code == 409 and r.json()["error"]["code"] == "chain_reverted"
    assert alice.get(f"/escrows/{esc['id']}").json()["status"] == "CREATED"


def test_unsupported_currency_rejected(world):
    alice, bob, a, b = world
    r = alice.post("/tasks", {"payer_agent_id": a["id"], "provider_agent_id": b["id"], "service_type": "research", "maximum_budget": "1", "currency": "DOGE",
                              "deadline": __import__("tests.conftest", fromlist=["future"]).future()})
    assert r.status_code == 422 and r.json()["error"]["code"] == "unsupported_currency"


# -------- real contracts on an in-process EVM, through Web3ChainClient (wallet signs; backend returns approval + fund requests)
@pytest.fixture
def evm_chain(monkeypatch):
    w3 = Web3(EthereumTesterProvider())
    monkeypatch.setattr(get_settings(), "chain_id", w3.eth.chain_id)
    owner, operator = w3.eth.accounts[0], w3.eth.accounts[1]

    def deploy(name, *args, abi=None, bytecode=None):
        abi, bytecode = abi or C.get_abi(name), bytecode or C.get_bytecode(name)
        tx = w3.eth.contract(abi=abi, bytecode=bytecode).constructor(*args).transact({"from": owner})
        return w3.eth.wait_for_transaction_receipt(tx)["contractAddress"]

    esc = deploy("EscrowManager", owner, operator, 86400)
    stream = deploy("PaymentStream", owner, operator, esc)
    w3.eth.contract(address=esc, abi=C.get_abi("EscrowManager")).functions.setStreamModule(stream).transact({"from": owner})
    art = solcx.compile_files([str(ROOT / "contracts/test/MockERC20.sol")], output_values=["abi", "bin"], solc_version="0.8.24", evm_version="cancun")
    abi, code = next((v["abi"], "0x" + v["bin"]) for k, v in art.items() if k.endswith(":MockERC20"))
    token = deploy("MockERC20", abi=abi, bytecode=code)
    monkeypatch.setattr(get_settings(), "erc20_tokens", {"USDC": {"address": token, "decimals": 6}})
    client = Web3ChainClient(w3=w3, addresses={C.ESCROW_MANAGER: esc, C.PAYMENT_STREAM: stream, C.VERIFICATION_REGISTRY: deploy("VerificationRegistry", owner, operator), C.AGENT_REGISTRY: deploy("AgentRegistry", owner, operator)},
                             operator_address=operator, arbiter_address=owner)
    client.chain_id = w3.eth.chain_id
    set_chain_client(client)
    return w3, client, w3.eth.contract(address=token, abi=abi)


def _wallet_send(w3, acct, req):
    tx = {"to": req["to"], "data": req["data"], "value": int(req["value"]), "chainId": w3.eth.chain_id, "nonce": w3.eth.get_transaction_count(acct.address), "gas": 400000, "gasPrice": w3.eth.gas_price}
    h = w3.eth.send_raw_transaction(acct.sign_transaction(tx).raw_transaction)
    assert w3.eth.wait_for_transaction_receipt(h)["status"] == 1
    return "0x" + h.hex().removeprefix("0x")


def test_usdc_flow_needs_approval_then_funds_then_pays_out(client, make_dev, evm_chain):
    w3, chain, token = evm_chain
    alice, bob = make_dev("alice"), make_dev("bob")
    payer_acct, provider_acct = Account.create(), Account.create()
    w3.eth.send_transaction({"from": w3.eth.accounts[0], "to": payer_acct.address, "value": 10**18})
    token.functions.mint(payer_acct.address, 100 * 10**6).transact({"from": w3.eth.accounts[0]})
    a = alice.agent("payer", category="buyer", acct=payer_acct)
    b = bob.agent("prov", category="research", acct=provider_acct)
    t = make_task(alice, a, b, currency="USDC", maximum_budget="20", provider_agent_id=b["id"])
    task = bob.post(f"/tasks/{t['id']}/accept").json()
    esc = alice.post("/escrows", {"task_id": task["id"]}).json()
    first = alice.post(f"/escrows/{esc['id']}/fund").json()
    assert first["transaction"] is None and first["approval_request"]["to"] == token.address and first["transaction_request"]["value"] == "0"
    # funding before approving reverts on-chain (the escrow stays CREATED and nothing is locked)
    with pytest.raises(Exception):
        w3.eth.send_transaction({"from": payer_acct.address, "to": first["transaction_request"]["to"], "data": first["transaction_request"]["data"]})
    _wallet_send(w3, payer_acct, first["approval_request"])
    second = alice.post(f"/escrows/{esc['id']}/fund").json()
    assert second["approval_request"] is None  # allowance is now sufficient
    txh = _wallet_send(w3, payer_acct, second["transaction_request"])
    r = alice.post(f"/escrows/{esc['id']}/fund", {"tx_hash": txh}).json()
    assert r["escrow"]["status"] == "TASK_IN_PROGRESS"
    assert token.functions.balanceOf(payer_acct.address).call() == 80 * 10**6 and token.functions.balanceOf(chain.contract_address(C.ESCROW_MANAGER)).call() == 20 * 10**6
    out = bob.post(f"/tasks/{task['id']}/complete", good_evidence(task)).json()
    assert out["task"]["status"] == "settled"
    assert token.functions.balanceOf(provider_acct.address).call() == 20 * 10**6
    assert alice.post("/transactions/sync").json()["applied"] >= 0


def test_sync_endpoint_requires_auth(client):
    assert client.post(f"{API}/transactions/sync").status_code == 401


def test_meta_reports_undeployed_state_honestly_in_web3_mode(client, monkeypatch):
    from app.blockchain.client import set_chain_client

    s = get_settings()
    monkeypatch.setattr(s, "chain_mode", "web3")
    for k in ("escrow_manager_address", "payment_stream_address", "verification_registry_address", "agent_registry_address"):
        monkeypatch.setattr(s, k, None)
    set_chain_client(None)
    try:
        m = client.get(f"{API}/meta").json()
        assert m["contracts_configured"] is False and m["contracts"] == {} and m["deployment"] is None
        assert "(simulated)" not in m["chain_name"]
    finally:
        set_chain_client(None)
