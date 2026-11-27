"""Full backend flow against the REAL compiled contracts on an in-process EVM (Web3ChainClient + eth-tester).

The payer's wallet signs and sends the funding transaction itself, exactly as a browser wallet would; the
backend only ever signs with its operator account.
"""
from __future__ import annotations

import pytest
from eth_account import Account
from web3 import EthereumTesterProvider, Web3

from app.blockchain import contracts as C
from app.blockchain.client import Web3ChainClient, set_chain_client
from app.db import SessionLocal
from tests.conftest import good_evidence, make_task

DAY = 86400


@pytest.fixture
def real_chain(monkeypatch):
    w3 = Web3(EthereumTesterProvider())
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "chain_id", w3.eth.chain_id)
    owner, operator = w3.eth.accounts[0], w3.eth.accounts[1]

    def deploy(name, *args):
        tx = w3.eth.contract(abi=C.get_abi(name), bytecode=C.get_bytecode(name)).constructor(*args).transact({"from": owner})
        return w3.eth.wait_for_transaction_receipt(tx)["contractAddress"]

    esc = deploy("EscrowManager", owner, operator, DAY)
    stream = deploy("PaymentStream", owner, operator, esc)
    w3.eth.contract(address=esc, abi=C.get_abi("EscrowManager")).functions.setStreamModule(stream).transact({"from": owner})
    addrs = {
        C.ESCROW_MANAGER: esc, C.PAYMENT_STREAM: stream,
        C.VERIFICATION_REGISTRY: deploy("VerificationRegistry", owner, operator),
        C.AGENT_REGISTRY: deploy("AgentRegistry", owner, operator),
    }
    client = Web3ChainClient(w3=w3, addresses=addrs, operator_address=operator, arbiter_address=owner)
    client.chain_id = w3.eth.chain_id
    set_chain_client(client)
    return w3, client


def _fund_wallet(w3, acct, eth=2):
    w3.eth.send_transaction({"from": w3.eth.accounts[0], "to": acct.address, "value": eth * 10**18})


def _wallet_sends(w3, acct, request):
    tx = {
        "to": request["to"], "data": request["data"], "value": int(request["value"]), "chainId": w3.eth.chain_id,
        "nonce": w3.eth.get_transaction_count(acct.address), "gas": 300000, "gasPrice": w3.eth.gas_price,
    }
    return "0x" + w3.eth.send_raw_transaction(acct.sign_transaction(tx).raw_transaction).hex().removeprefix("0x")


def test_end_to_end_on_real_contracts(client, make_dev, real_chain):
    w3, chain = real_chain
    alice, bob = make_dev("alice"), make_dev("bob")
    payer_acct, provider_acct = Account.create(), Account.create()
    _fund_wallet(w3, payer_acct)
    a = alice.agent("payer", category="buyer", acct=payer_acct)
    b = bob.agent("provider", category="research", acct=provider_acct)

    task = bob.post(f"/tasks/{make_task(alice, a, b)['id']}/accept").json()
    esc = alice.post("/escrows", {"task_id": task["id"]}).json()
    assert alice.get(f"/escrows/{esc['id']}").json()["status"] == "CREATED"

    # real mode: backend returns an unsigned transaction request instead of moving money itself
    r = alice.post(f"/escrows/{esc['id']}/fund").json()
    assert r["transaction"] is None and r["transaction_request"]["to"] == chain.contract_address(C.ESCROW_MANAGER)
    provider_before = w3.eth.get_balance(provider_acct.address)
    tx_hash = _wallet_sends(w3, payer_acct, r["transaction_request"])

    r = alice.post(f"/escrows/{esc['id']}/fund", {"tx_hash": tx_hash}).json()
    assert r["escrow"]["status"] == "TASK_IN_PROGRESS", r  # event confirmed -> FUNDED -> auto-started on chain
    assert w3.eth.get_balance(chain.contract_address(C.ESCROW_MANAGER)) == 10**16

    out = bob.post(f"/tasks/{task['id']}/complete", good_evidence(task)).json()
    assert out["verification"]["status"] == "verified" and out["task"]["status"] == "settled"
    assert w3.eth.get_balance(provider_acct.address) - provider_before == 10**16
    assert w3.eth.get_balance(chain.contract_address(C.ESCROW_MANAGER)) == 0

    state = chain.get_escrow_state(esc["onchain_id"])
    assert state["status"] == 7 and state["released"] == 10**16

    from app.workers.tasks import reconcile_escrows

    with SessionLocal() as db:
        assert reconcile_escrows(db)["mismatches"] == []
    types = {t["transaction_type"]: t["status"] for t in alice.get(f"/transactions?escrow_id={esc['id']}").json()["items"]}
    assert types["escrow_release"] == "confirmed" and types["escrow_fund"] == "confirmed"


def test_stream_on_real_contracts_and_wrong_funding_amount(client, make_dev, real_chain):
    w3, chain = real_chain
    alice, bob = make_dev("alice"), make_dev("bob")
    payer_acct, provider_acct = Account.create(), Account.create()
    _fund_wallet(w3, payer_acct)
    a = alice.agent("payer", category="buyer", acct=payer_acct)
    b = bob.agent("provider", category="research", acct=provider_acct)
    task = bob.post(f"/tasks/{make_task(alice, a, b, maximum_budget='0.02', payment_mode='stream')['id']}/accept").json()
    esc = alice.post("/escrows", {"task_id": task["id"]}).json()
    req = alice.post(f"/escrows/{esc['id']}/fund").json()["transaction_request"]

    # underfunding is rejected by the contract; escrow stays CREATED
    with pytest.raises(Exception):
        w3.eth.send_transaction({"from": w3.eth.accounts[0], "to": req["to"], "data": req["data"], "value": 1})
    assert alice.get(f"/escrows/{esc['id']}").json()["status"] == "CREATED"

    alice.post(f"/escrows/{esc['id']}/fund", {"tx_hash": _wallet_sends(w3, payer_acct, req)})
    s = alice.post("/streams", {"escrow_id": esc["id"], "authorized_limit": "0.01", "rate": "0.0001"})
    assert s.status_code == 201, s.text
    sid = s.json()["id"]
    bob.post(f"/streams/{sid}/usage", {"event_id": "u1", "quantity": "60"})
    before = w3.eth.get_balance(provider_acct.address)
    r = bob.post(f"/streams/{sid}/settle")
    assert r.status_code == 200, r.text
    assert w3.eth.get_balance(provider_acct.address) - before == 6 * 10**15
    assert alice.get(f"/streams/{sid}").json()["settled_amount"] == "0.006"
    assert alice.post(f"/streams/{sid}/stop").status_code == 200
