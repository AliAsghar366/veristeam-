"""Security validation: injection, XSS payload handling, token tampering, replay, authorization, secret leakage, rate limiting."""
import shutil
import subprocess
import time

import jwt
import pytest

from app.core.config import get_settings
from tests.conftest import API, good_evidence, make_task

PAYLOADS = ["'; DROP TABLE users; --", "\" OR 1=1 --", "<script>alert(1)</script>", "${jndi:ldap://x}", "../../etc/passwd", "%00", "\\x00"]


def test_sql_injection_strings_are_inert(world):
    alice, bob, a, b = world
    for p in PAYLOADS:
        assert alice.get("/services", params={"q": p, "category": p}).status_code == 200
        assert alice.get("/agents", params={"category": p}).status_code == 200
        assert alice.get("/transactions", params={"escrow_id": p}).status_code in (404, 200)
        assert alice.get(f"/tasks/{p}").status_code in (404, 422)
    assert alice.get("/agents").json()["total"] >= 2  # tables intact


def test_xss_payloads_are_stored_verbatim_as_data_never_markup(make_dev):
    dev = make_dev()
    from eth_account import Account

    acct = Account.create()
    dev.verify_wallet(acct)
    name = "<img src=x onerror=alert(1)>"
    r = dev.post("/agents", {"name": name, "category": "research", "wallet_address": acct.address, "description": "<script>alert(1)</script>", "pricing_model": {"type": "fixed", "fixed_price": "0.01"}})
    assert r.status_code == 201
    assert r.headers["content-type"].startswith("application/json")  # never rendered as HTML by the API
    assert dev.get(f"/agents/{r.json()['id']}").json()["name"] == name


def test_tampered_and_forged_tokens_rejected(client, make_dev):
    dev = make_dev()
    s = get_settings()
    forged = jwt.encode({"sub": dev.user["id"], "role": "admin", "exp": int(time.time()) + 600, "typ": "access"}, "wrong-secret-wrong-secret-wrong-secret", algorithm="HS256")
    assert client.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {forged}"}).status_code == 401
    none_alg = jwt.encode({"sub": dev.user["id"], "typ": "access", "exp": int(time.time()) + 600}, None, algorithm="none")
    assert client.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {none_alg}"}).status_code == 401
    expired = jwt.encode({"sub": dev.user["id"], "typ": "access", "exp": int(time.time()) - 5}, s.jwt_secret, algorithm=s.jwt_algorithm)
    assert client.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {expired}"}).status_code == 401
    # a valid signature on a non-access token type is refused
    other = jwt.encode({"sub": dev.user["id"], "typ": "refresh", "exp": int(time.time()) + 600}, s.jwt_secret, algorithm=s.jwt_algorithm)
    assert client.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {other}"}).status_code == 401
    # privilege escalation through a self-signed role claim has no effect: role comes from the database
    legit = jwt.encode({"sub": dev.user["id"], "role": "admin", "typ": "access", "exp": int(time.time()) + 600}, s.jwt_secret, algorithm=s.jwt_algorithm)
    assert client.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {legit}"}).json()["role"] == "developer"


def test_mass_assignment_and_unknown_fields_rejected(world):
    alice, bob, a, b = world
    assert alice.post("/tasks", {**{"payer_agent_id": a["id"], "provider_agent_id": b["id"], "service_type": "research", "maximum_budget": "0.01", "deadline": "2099-01-01T00:00:00Z"}, "status": "settled"}).status_code == 422
    assert alice.patch(f"/agents/{a['id']}", {"owner_id": bob.user["id"]}).status_code == 422
    assert alice.patch(f"/agents/{a['id']}", {"status": "suspended"}).status_code == 403


def test_no_secrets_in_responses(world):
    alice, bob, a, b = world
    for path in (f"/agents/{a['id']}", "/agents?mine=true", "/auth/me", "/auth/wallets"):
        text = alice.get(path).text
        assert "password" not in text and "api_key_hash" not in text and a["api_key"] not in text
    assert "api_key" not in bob.get(f"/agents/{a['id']}").json()


def test_replayed_signature_and_nonce_reuse(make_dev):
    from eth_account import Account
    from eth_account.messages import encode_defunct

    dev, other = make_dev(), make_dev()
    acct = Account.create()
    ch = dev.post("/auth/wallet/challenge", {"address": acct.address}).json()
    sig = acct.sign_message(encode_defunct(text=ch["message"])).signature.hex()
    assert dev.post("/auth/wallet/verify", {"address": acct.address, "signature": sig}).status_code == 200
    # the same signature cannot be replayed by another account to claim the wallet
    other.post("/auth/wallet/challenge", {"address": acct.address})
    assert other.post("/auth/wallet/verify", {"address": acct.address, "signature": sig}).status_code in (401, 404, 409)


def test_oversized_and_malformed_bodies(client, make_dev):
    dev = make_dev()
    assert client.post(f"{API}/auth/login", content=b"{not json", headers={"content-type": "application/json"}).status_code == 422
    assert dev.post("/agents", {"name": "x" * 5000, "category": "cat", "wallet_address": "0x0"}).status_code == 422
    assert dev.post("/tasks", {"payer_agent_id": ["a"], "maximum_budget": {"x": 1}}).status_code == 422


def test_rate_limit_in_process(client, monkeypatch):
    from app.core.config import get_settings

    s = get_settings()
    monkeypatch.setattr(s, "rate_limit_enabled", True)
    monkeypatch.setattr(s, "rate_limit_auth_per_minute", 3)
    from app.core import rate_limit

    codes = [client.post(f"{API}/auth/login", json={"email": "a@b.co", "password": "xxxxxxxxxxxx"}).status_code for _ in range(6)]
    assert 429 in codes and codes[0] == 401


@pytest.mark.skipif(not shutil.which("redis-server"), reason="redis-server not installed")
def test_rate_limit_shared_via_redis(client, monkeypatch):
    port = 6391
    proc = subprocess.Popen(["redis-server", "--port", str(port), "--save", "", "--appendonly", "no"], stdout=subprocess.DEVNULL)
    try:
        time.sleep(0.6)
        s = get_settings()
        monkeypatch.setattr(s, "rate_limit_enabled", True)
        monkeypatch.setattr(s, "redis_url", f"redis://127.0.0.1:{port}/0")
        monkeypatch.setattr(s, "rate_limit_auth_per_minute", 2)
        codes = [client.post(f"{API}/auth/login", json={"email": "redis@b.co", "password": "xxxxxxxxxxxx"}).status_code for _ in range(5)]
        assert codes[:2] == [401, 401] and set(codes[2:]) == {429}
        monkeypatch.setattr(s, "redis_url", "redis://127.0.0.1:1/0")  # Redis down: fails open, not closed
        assert client.post(f"{API}/auth/login", json={"email": "redis@b.co", "password": "xxxxxxxxxxxx"}).status_code == 401
    finally:
        proc.terminate()
