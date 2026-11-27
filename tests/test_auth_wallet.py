from eth_account import Account
from eth_account.messages import encode_defunct

from tests.conftest import API


def test_register_login_and_duplicate(client):
    r = client.post(f"{API}/auth/register", json={"email": "A@Example.com", "password": "long-enough-password"})
    assert r.status_code == 201
    assert client.post(f"{API}/auth/register", json={"email": "a@example.com", "password": "long-enough-password"}).status_code == 409
    assert client.post(f"{API}/auth/login", json={"email": "a@example.com", "password": "wrong-password-x"}).status_code == 401
    ok = client.post(f"{API}/auth/login", json={"email": "a@example.com", "password": "long-enough-password"})
    assert ok.status_code == 200 and ok.json()["access_token"]
    assert client.post(f"{API}/auth/register", json={"email": "b@example.com", "password": "short"}).status_code == 422


def test_requires_auth(client):
    assert client.get(f"{API}/agents").status_code == 401
    assert client.get(f"{API}/agents", headers={"Authorization": "Bearer nope"}).status_code == 401


def test_wallet_signature_flow_and_replay_protection(make_dev):
    dev = make_dev()
    acct = Account.create()
    ch = dev.post("/auth/wallet/challenge", {"address": acct.address}).json()
    sig = acct.sign_message(encode_defunct(text=ch["message"])).signature.hex()
    assert dev.post("/auth/wallet/verify", {"address": acct.address, "signature": sig}).status_code == 200
    # signature cannot be replayed
    r = dev.post("/auth/wallet/verify", {"address": acct.address, "signature": sig})
    assert r.status_code == 404 and r.json()["error"]["code"] == "challenge_not_found"


def test_wallet_signature_from_wrong_key_rejected(make_dev):
    dev = make_dev()
    acct, attacker = Account.create(), Account.create()
    ch = dev.post("/auth/wallet/challenge", {"address": acct.address}).json()
    bad = attacker.sign_message(encode_defunct(text=ch["message"])).signature.hex()
    r = dev.post("/auth/wallet/verify", {"address": acct.address, "signature": bad})
    assert r.status_code == 401 and r.json()["error"]["code"] == "invalid_signature"
    # agent registration is refused for an unverified wallet
    r = dev.post("/agents", {"name": "ghost", "category": "x1", "wallet_address": acct.address})
    assert r.status_code == 403 and r.json()["error"]["code"] == "wallet_not_verified"


def test_wallet_cannot_be_claimed_by_second_account(make_dev):
    a, b = make_dev(), make_dev()
    a.verify_wallet()
    r = b.post("/auth/wallet/challenge", {"address": a.acct.address})
    assert r.status_code == 409 and r.json()["error"]["code"] == "wallet_taken"


def test_expired_challenge(make_dev):
    from datetime import timedelta

    from app.db import SessionLocal
    from app.models.entities import WalletChallenge
    from app.utils.ids import utcnow

    dev = make_dev()
    acct = Account.create()
    ch = dev.post("/auth/wallet/challenge", {"address": acct.address}).json()
    with SessionLocal() as db:
        row = db.get(WalletChallenge, ch["challenge_id"])
        row.expires_at = utcnow() - timedelta(minutes=1)
        db.commit()
    sig = acct.sign_message(encode_defunct(text=ch["message"])).signature.hex()
    assert dev.post("/auth/wallet/verify", {"address": acct.address, "signature": sig}).status_code == 422
