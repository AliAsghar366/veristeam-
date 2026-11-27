from tests.conftest import API


def test_register_returns_key_once_and_hides_private_fields(world, client):
    alice, bob, a, b = world
    assert a["api_key"].startswith("vsk_") and a["status"] == "active"
    assert "api_key" not in alice.get(f"/agents/{a['id']}").json()
    # other developers see the public view only
    pub = bob.get(f"/agents/{a['id']}").json()
    assert "spending_permissions" not in pub and "owner_id" not in pub and "api_key_prefix" not in pub


def test_only_owner_can_modify(world):
    alice, bob, a, b = world
    assert bob.patch(f"/agents/{a['id']}", {"name": "hijacked"}).status_code == 403
    assert alice.patch(f"/agents/{a['id']}", {"description": "new"}).json()["description"] == "new"


def test_status_changes_and_discovery(world, make_dev):
    alice, bob, a, b = world
    found = alice.get("/services?category=research").json()
    assert [x["id"] for x in found["items"]] == [b["id"]]
    assert bob.patch(f"/agents/{b['id']}", {"status": "inactive"}).json()["status"] == "inactive"
    assert alice.get("/services?category=research").json()["total"] == 0
    # inactive agents are not visible to others
    assert alice.get(f"/agents/{b['id']}").status_code == 404
    # owner can not self-suspend; cannot un-suspend
    assert bob.patch(f"/agents/{b['id']}", {"status": "suspended"}).status_code == 403


def test_agent_api_key_authenticates_only_that_agent(world, client):
    alice, bob, a, b = world
    h = {"X-API-Key": b["api_key"]}
    assert client.get(f"{API}/agents?mine=true", headers=h).status_code == 200
    # an agent key cannot manage wallets / register more agents
    r = client.post(f"{API}/agents", json={"name": "x1", "category": "yy", "wallet_address": b["wallet_address"]}, headers=h)
    assert r.status_code == 403
    assert client.get(f"{API}/agents", headers={"X-API-Key": "vsk_bogus"}).status_code == 401


def test_invalid_pricing_and_float_money_rejected(make_dev):
    dev = make_dev()
    from eth_account import Account

    acct = Account.create()
    dev.verify_wallet(acct)
    base = {"name": "p1", "category": "cat", "wallet_address": acct.address}
    r = dev.post("/agents", {**base, "pricing_model": {"type": "fixed", "fixed_price": 0.01}})
    assert r.status_code == 422  # floats are rejected
    r = dev.post("/agents", {**base, "pricing_model": {"type": "fixed", "fixed_price": "0.0000000000000000001"}})
    assert r.status_code == 422  # beyond 18 decimals
    r = dev.post("/agents", {**base, "pricing_model": {"type": "time"}})
    assert r.status_code == 422
    r = dev.post("/agents", {**base, "endpoint": "ftp://x"})
    assert r.status_code == 422


def test_public_meta_endpoint(client):
    r = client.get(f"{API}/meta")
    assert r.status_code == 200
    body = r.json()
    assert body["chain_id"] == 43113 and body["chain_id_hex"] == "0xa869" and body["currency"] == "AVAX" and body["tokens"][0]["symbol"] == "USDC" and set(body["contracts"]) == {"AgentRegistry", "EscrowManager", "PaymentStream", "VerificationRegistry"}
