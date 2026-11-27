from __future__ import annotations

import os
import tempfile

_tmp = tempfile.mkdtemp(prefix="veristream-test-")
os.environ.update(
    APP_ENV="test",
    DATABASE_URL=os.environ.get("TEST_DATABASE_URL", f"sqlite:///{_tmp}/test.db"),
    JWT_SECRET="test-secret-test-secret-test-secret-123456",
    CHAIN_MODE="mock",
    RATE_LIMIT_ENABLED="false",
    CHAIN_CONFIRMATIONS="1",
    CHAIN_AUTO_SYNC="true",
)

import pytest  # noqa: E402
from eth_account import Account  # noqa: E402
from eth_account.messages import encode_defunct  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.blockchain.client import MockChainClient, set_chain_client  # noqa: E402
from app.db import Base, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.websocket.manager import hub  # noqa: E402

API = "/api/v1"


@pytest.fixture(autouse=True)
def fresh_state():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    chain = MockChainClient()
    set_chain_client(chain)
    hub.recent.clear()
    yield chain


@pytest.fixture
def chain(fresh_state) -> MockChainClient:
    return fresh_state


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


class Dev:
    """A developer account with a verified wallet."""

    def __init__(self, client: TestClient, email: str):
        self.client = client
        r = client.post(f"{API}/auth/register", json={"email": email, "password": "correct-horse-battery"})
        assert r.status_code == 201, r.text
        self.token = r.json()["access_token"]
        self.user = r.json()["user"]
        self.h = {"Authorization": f"Bearer {self.token}"}
        self.acct = Account.create()

    def verify_wallet(self, acct=None):
        acct = acct or self.acct
        ch = self.client.post(f"{API}/auth/wallet/challenge", json={"address": acct.address}, headers=self.h).json()
        sig = acct.sign_message(encode_defunct(text=ch["message"])).signature.hex()
        r = self.client.post(f"{API}/auth/wallet/verify", json={"address": acct.address, "signature": sig}, headers=self.h)
        assert r.status_code == 200, r.text
        return r.json()

    def agent(self, name="agent", category="research", pricing=None, perms=None, acct=None):
        acct = acct or Account.create()
        self.verify_wallet(acct)
        body = {
            "name": name, "category": category, "wallet_address": acct.address, "description": "test agent",
            "pricing_model": pricing or {"type": "fixed", "fixed_price": "0.01"},
            "spending_permissions": perms or {},
        }
        r = self.client.post(f"{API}/agents", json=body, headers=self.h)
        assert r.status_code == 201, r.text
        return r.json()

    def get(self, path, **kw):
        return self.client.get(f"{API}{path}", headers={**self.h, **kw.pop("headers", {})}, **kw)

    def post(self, path, json=None, **kw):
        return self.client.post(f"{API}{path}", json=json, headers={**self.h, **kw.pop("headers", {})}, **kw)

    def patch(self, path, json=None):
        return self.client.patch(f"{API}{path}", json=json, headers=self.h)


@pytest.fixture
def make_dev(client):
    counter = iter(range(1000))

    def _make(prefix="dev"):
        return Dev(client, f"{prefix}{next(counter)}@example.com")

    return _make


@pytest.fixture
def world(make_dev):
    """Payer agent A and provider agent B owned by different developers."""
    alice, bob = make_dev("alice"), make_dev("bob")
    a = alice.agent("agent-a", category="buyer")
    b = bob.agent("agent-b", category="research")
    return alice, bob, a, b


def future(hours=24):
    from datetime import datetime, timedelta, timezone

    return (datetime.now(timezone.utc) + timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M:%SZ")


def make_task(alice, a, b, **over):
    body = {
        "payer_agent_id": a["id"], "provider_agent_id": b["id"], "service_type": "research", "maximum_budget": "0.01",
        "currency": "AVAX", "verification_required": True, "deadline": future(),
        "verification_spec": {"output_format": "json", "required_fields": ["summary"], "min_length": 10},
        "input": {"topic": "agents"},
    }
    body.update(over)
    r = alice.post("/tasks", body)
    assert r.status_code == 201, r.text
    return r.json()


def good_evidence(task, output=None):
    return {"execution_id": task["execution_id"], "output": output or {"summary": "A thorough summary of agent payments."}}
