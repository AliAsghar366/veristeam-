"""Demo accounts for testers (app/demo.py): seeded through the real services, simulated chain only, never in production."""
import pytest
from pydantic import ValidationError

from app.core.config import Settings, get_settings
from app.db import SessionLocal
from app.demo import DEMO_ACCOUNTS, ensure_demo
from tests.conftest import API, future


def _login(client, account):
    r = client.post(f"{API}/auth/login", json={"email": account["email"], "password": account["password"]})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}, r.json()["user"]


def test_seed_creates_accounts_wallets_agents_and_one_settled_payment(client):
    with SessionLocal() as db:
        accounts = {a["persona"]: a for a in ensure_demo(db)}
    assert set(accounts) == {"payer", "provider", "admin"}

    payer_h, payer = _login(client, accounts["payer"])
    provider_h, _ = _login(client, accounts["provider"])
    _, admin = _login(client, accounts["admin"])
    assert payer["role"] == "developer" and admin["role"] == "admin"

    # wallets were verified through the signature challenge, so agents could be registered
    assert client.get(f"{API}/auth/wallets", headers=payer_h).json()[0]["verified_at"]
    mine = client.get(f"{API}/agents?mine=true", headers=provider_h).json()["items"]
    assert {a["name"] for a in mine} == {a["name"] for a in DEMO_ACCOUNTS[1]["agents"]}
    assert all(a["status"] == "active" for a in mine)

    # the replayed payment really went through escrow, verification and release
    tasks = client.get(f"{API}/tasks", headers=payer_h).json()["items"]
    assert [t["status"] for t in tasks] == ["settled"]
    overview = client.get(f"{API}/analytics/overview", headers=payer_h).json()
    assert overview["escrows"]["released"] == "0.01" and overview["verifications"]["success_rate"] == 1.0


def test_seed_is_idempotent(client):
    with SessionLocal() as db:
        ensure_demo(db)
        ensure_demo(db)
    h, _ = _login(client, {"email": DEMO_ACCOUNTS[0]["email"], "password": get_settings().demo_password})
    assert client.get(f"{API}/agents?mine=true", headers=h).json()["total"] == 1
    assert client.get(f"{API}/tasks", headers=h).json()["total"] == 1


def test_demo_accounts_work_end_to_end_without_a_browser_wallet(client):
    """What a tester does by hand: payer requests, provider accepts, payer funds, provider delivers, escrow releases."""
    with SessionLocal() as db:
        accounts = {a["persona"]: a for a in ensure_demo(db)}
    payer_h, _ = _login(client, accounts["payer"])
    provider_h, _ = _login(client, accounts["provider"])
    buyer = client.get(f"{API}/agents?mine=true", headers=payer_h).json()["items"][0]
    seller = next(a for a in client.get(f"{API}/agents?mine=true", headers=provider_h).json()["items"] if a["name"] == "ledger-data")

    task = client.post(f"{API}/tasks", headers=payer_h, json={
        "payer_agent_id": buyer["id"], "provider_agent_id": seller["id"], "service_type": "data", "maximum_budget": "0.005",
        "deadline": future(), "verification_spec": {"output_format": "json", "required_fields": ["rows"]}, "input": {},
    }).json()
    task = client.post(f"{API}/tasks/{task['id']}/accept", headers=provider_h).json()
    esc = client.post(f"{API}/escrows", headers=payer_h, json={"task_id": task["id"]}).json()
    funded = client.post(f"{API}/escrows/{esc['id']}/fund", headers=payer_h).json()
    assert funded["escrow"]["status"] == "TASK_IN_PROGRESS"
    done = client.post(
        f"{API}/tasks/{task['id']}/complete", headers=provider_h, json={"execution_id": task["execution_id"], "output": {"rows": [1, 2, 3]}}
    ).json()
    assert done["verification"]["status"] == "verified" and done["task"]["status"] == "settled"
    assert client.get(f"{API}/escrows/{esc['id']}", headers=payer_h).json()["status"] == "RELEASED"


def test_meta_lists_demo_accounts_only_when_enabled(client, monkeypatch):
    assert client.get(f"{API}/meta").json()["demo_accounts"] == []
    monkeypatch.setattr(get_settings(), "demo_accounts", True)
    listed = client.get(f"{API}/meta").json()["demo_accounts"]
    assert [a["persona"] for a in listed] == ["payer", "provider", "admin"]


def test_demo_accounts_are_refused_on_a_real_chain_and_in_production():
    with pytest.raises(ValidationError, match="CHAIN_MODE=mock"):
        Settings(demo_accounts=True, chain_mode="web3")
    with pytest.raises(ValidationError):
        Settings(demo_accounts=True, chain_mode="web3", app_env="production", jwt_secret="x" * 48)
    assert Settings(demo_accounts=True, chain_mode="mock").demo_accounts is True
