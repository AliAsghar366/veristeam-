import pytest

from tests.conftest import API, good_evidence, make_task


def funded(world):
    alice, bob, a, b = world
    task = bob.post(f"/tasks/{make_task(alice, a, b)['id']}/accept").json()
    esc = alice.post("/escrows", {"task_id": task["id"]}).json()
    alice.post(f"/escrows/{esc['id']}/fund")
    return task, esc


def test_incomplete_task_cannot_be_completed_or_released(world):
    alice, bob, a, b = world
    task = bob.post(f"/tasks/{make_task(alice, a, b)['id']}/accept").json()
    # not funded yet
    r = bob.post(f"/tasks/{task['id']}/complete", good_evidence(task))
    assert r.status_code == 409 and r.json()["error"]["code"] == "invalid_task_state"
    esc = alice.post("/escrows", {"task_id": task["id"]}).json()
    # a provider can not release funds by merely claiming completion
    assert bob.post(f"/escrows/{esc['id']}/release").status_code == 409
    alice.post(f"/escrows/{esc['id']}/fund")
    assert bob.post(f"/escrows/{esc['id']}/release").status_code == 409
    assert alice.get(f"/escrows/{esc['id']}").json()["status"] == "TASK_IN_PROGRESS"


def test_rejected_verification_blocks_payment_then_refund_after_window(world, chain):
    alice, bob, a, b = world
    task, esc = funded(world)
    r = bob.post(f"/tasks/{task['id']}/complete", good_evidence(task, {"wrong": "shape"}))
    assert r.status_code == 200
    assert r.json()["verification"]["status"] == "rejected"
    names = {c["name"] for c in r.json()["verification"]["result"]["checks"] if not c["passed"]}
    assert "required_fields" in names
    assert alice.get(f"/escrows/{esc['id']}").json()["status"] == "REJECTED"
    assert chain.balances.get(b["wallet_address"], 0) == 0
    # dispute window still open -> no refund yet
    assert alice.post(f"/escrows/{esc['id']}/refund").json()["error"]["code"] == "dispute_window_open"
    chain.advance_time(86400 + 5)
    r = alice.post(f"/escrows/{esc['id']}/refund")
    assert r.status_code == 200 and r.json()["escrow"]["status"] == "REFUNDED"
    assert chain.balances[a["wallet_address"]] == 10**16
    assert alice.post(f"/escrows/{esc['id']}/refund").status_code == 409


def test_refund_after_deadline_when_provider_never_delivers(world, chain):
    alice, bob, a, b = world
    task, esc = funded(world)
    assert alice.post(f"/escrows/{esc['id']}/refund").json()["error"]["code"] == "deadline_not_passed"
    chain.advance_time(3 * 86400)
    assert alice.post(f"/escrows/{esc['id']}/refund").json()["escrow"]["status"] == "REFUNDED"
    # late completion impossible
    r = bob.post(f"/tasks/{task['id']}/complete", good_evidence(task))
    assert r.status_code == 409


def test_failed_chain_transaction_leaves_no_partial_state(world, chain, monkeypatch):
    alice, bob, a, b = world
    task = bob.post(f"/tasks/{make_task(alice, a, b)['id']}/accept").json()
    esc = alice.post("/escrows", {"task_id": task["id"]}).json()
    # the payer's wallet cannot fund twice / wrong amount: simulate on-chain revert
    orig = chain.send

    def reverting(contract, function, args, **kw):
        if function == "fund":
            from app.blockchain.client import ChainRevert

            raise ChainRevert("WrongAmount")
        return orig(contract, function, args, **kw)

    monkeypatch.setattr(chain, "send", reverting)
    r = alice.post(f"/escrows/{esc['id']}/fund")
    assert r.status_code == 409 and r.json()["error"]["code"] == "chain_reverted"
    assert alice.get(f"/escrows/{esc['id']}").json()["status"] == "CREATED"
    assert any(e.type == "transaction.failed" for e in __import__("app.websocket.manager", fromlist=["hub"]).hub.recent)


def test_network_outage_returns_503_and_changes_nothing(world, chain):
    alice, bob, a, b = world
    task = bob.post(f"/tasks/{make_task(alice, a, b)['id']}/accept").json()
    chain.offline = True
    r = alice.post("/escrows", {"task_id": task["id"]})
    assert r.status_code == 503 and r.json()["error"]["code"] == "chain_unavailable"
    chain.offline = False
    assert alice.get("/escrows").json()["total"] == 0
    assert alice.post("/escrows", {"task_id": task["id"]}).status_code == 201  # recovers cleanly


def test_duplicate_release_and_settlement_are_harmless(world, chain):
    alice, bob, a, b = world
    task, esc = funded(world)
    bob.post(f"/tasks/{task['id']}/complete", good_evidence(task))
    assert chain.balances[b["wallet_address"]] == 10**16
    r = alice.post(f"/escrows/{esc['id']}/release")
    assert r.status_code == 200 and r.json()["escrow"]["status"] == "RELEASED"
    assert chain.balances[b["wallet_address"]] == 10**16  # still paid exactly once


def test_replayed_artifact_cannot_verify_another_task(world, chain):
    alice, bob, a, b = world
    task, _ = funded(world)
    out = {"summary": "identical deliverable reused across tasks"}
    assert bob.post(f"/tasks/{task['id']}/complete", good_evidence(task, out)).json()["verification"]["status"] == "verified"
    task2 = bob.post(f"/tasks/{make_task(alice, a, b)['id']}/accept").json()
    esc2 = alice.post("/escrows", {"task_id": task2["id"]}).json()
    alice.post(f"/escrows/{esc2['id']}/fund")
    r = bob.post(f"/tasks/{task2['id']}/complete", good_evidence(task2, out))
    ver = r.json()["verification"]
    assert ver["status"] == "rejected"
    assert any(c["name"] == "artifact_not_replayed" and not c["passed"] for c in ver["result"]["checks"])


def test_evidence_bound_to_execution(world):
    alice, bob, a, b = world
    task, _ = funded(world)
    r = bob.post(f"/tasks/{task['id']}/complete", {"execution_id": "exec_forged", "output": {"summary": "x" * 20}})
    assert r.status_code == 403 and r.json()["error"]["code"] == "execution_mismatch"
    wrong_hash = {"execution_id": task["execution_id"], "output": {"summary": "x" * 20}, "artifact_hash": "0x" + "ab" * 32}
    assert bob.post(f"/tasks/{task['id']}/complete", wrong_hash).status_code == 422


def test_access_control_between_developers(world, make_dev):
    alice, bob, a, b = world
    mallory = make_dev("mallory")
    task = make_task(alice, a, b)
    assert mallory.get(f"/tasks/{task['id']}").status_code == 404
    assert mallory.post(f"/tasks/{task['id']}/accept").status_code == 403
    assert alice.post(f"/tasks/{task['id']}/accept").status_code == 403  # payer cannot accept for provider
    bob.post(f"/tasks/{task['id']}/accept")
    assert bob.post("/escrows", {"task_id": task["id"]}).status_code == 403  # provider can't create the payer's escrow
    esc = alice.post("/escrows", {"task_id": task["id"]}).json()
    assert mallory.post(f"/escrows/{esc['id']}/fund").status_code == 403
    assert mallory.get(f"/escrows/{esc['id']}").status_code == 404
    assert make_dev("x").post(f"/escrows/{esc['id']}/dispute", {"reason": "not a participant"}).status_code == 403


def test_spending_policy_enforced(make_dev):
    alice, bob = make_dev("pa"), make_dev("pb")
    a = alice.agent("capped", category="buyer", perms={"max_per_task": "0.005", "allowed_categories": ["research"]})
    b = bob.agent("prov", category="research")
    r = alice.post("/tasks", {"payer_agent_id": a["id"], "provider_agent_id": b["id"], "service_type": "research",
                              "maximum_budget": "0.01", "deadline": __import__("tests.conftest", fromlist=["future"]).future()})
    assert r.status_code == 403 and r.json()["error"]["code"] == "spending_policy_violation"


def test_provider_discovery_when_unspecified(world):
    alice, bob, a, b = world
    r = alice.post("/tasks", {"payer_agent_id": a["id"], "service_type": "research", "maximum_budget": "0.02",
                              "deadline": __import__("tests.conftest", fromlist=["future"]).future()})
    assert r.status_code == 201 and r.json()["provider_agent_id"] == b["id"]
    r = alice.post("/tasks", {"payer_agent_id": a["id"], "service_type": "nothing-here", "maximum_budget": "0.02",
                              "deadline": __import__("tests.conftest", fromlist=["future"]).future()})
    assert r.status_code == 404


def test_dispute_and_resolution_splits_funds(world, chain, make_dev):
    alice, bob, a, b = world
    task, esc = funded(world)
    bob.post(f"/tasks/{task['id']}/complete", good_evidence(task, {"bad": 1}))  # rejected
    d = bob.post(f"/escrows/{esc['id']}/dispute", {"reason": "the criteria were unreasonable"})
    assert d.status_code == 201
    assert alice.get(f"/escrows/{esc['id']}").json()["status"] == "DISPUTED"
    assert alice.post(f"/escrows/{esc['id']}/refund").status_code == 409  # frozen while disputed
    assert bob.post(f"/escrows/{esc['id']}/dispute/resolve", {"provider_amount": "0.01"}).status_code == 403  # admin only

    from app.db import SessionLocal
    from app.models.entities import User

    with SessionLocal() as db:
        u = db.get(User, alice.user["id"])
        u.role = "admin"
        db.commit()
    r = alice.client.post(f"{API}/auth/login", json={"email": alice.user["email"], "password": "correct-horse-battery"})
    admin = {"Authorization": f"Bearer {r.json()['access_token']}"}
    r = alice.client.post(f"{API}/escrows/{esc['id']}/dispute/resolve", json={"provider_amount": "0.004"}, headers=admin)
    assert r.status_code == 200, r.text
    e = alice.get(f"/escrows/{esc['id']}").json()
    assert e["status"] == "RESOLUTION"
    assert e["released_amount"] == "0.004" and e["refunded_amount"] == "0.006"
    assert chain.balances[b["wallet_address"]] == 4 * 10**15 and chain.balances[a["wallet_address"]] == 6 * 10**15


def test_payer_approval_flow_when_verification_not_required(world, chain):
    alice, bob, a, b = world
    task = bob.post(f"/tasks/{make_task(alice, a, b, verification_required=False)['id']}/accept").json()
    esc = alice.post("/escrows", {"task_id": task["id"]}).json()
    alice.post(f"/escrows/{esc['id']}/fund")
    r = bob.post(f"/tasks/{task['id']}/complete", good_evidence(task)).json()
    assert r["verification"] is None
    assert alice.get(f"/escrows/{esc['id']}").json()["status"] == "AWAITING_VERIFICATION"
    assert bob.post(f"/escrows/{esc['id']}/release").status_code == 403  # only the payer may approve
    assert alice.post(f"/escrows/{esc['id']}/release").json()["escrow"]["status"] == "RELEASED"
    assert chain.balances[b["wallet_address"]] == 10**16


def test_idempotency_key_replays_response(world):
    alice, bob, a, b = world
    body = {"payer_agent_id": a["id"], "provider_agent_id": b["id"], "service_type": "research", "maximum_budget": "0.01",
            "deadline": __import__("tests.conftest", fromlist=["future"]).future()}
    h = {"Idempotency-Key": "key-123"}
    r1 = alice.post("/tasks", body, headers=h)
    r2 = alice.post("/tasks", body, headers=h)
    assert r1.status_code == 201 and r2.status_code == 201 and r1.json()["id"] == r2.json()["id"]
    assert r2.headers.get("Idempotency-Replayed") == "true"
    assert alice.get("/tasks").json()["total"] == 1
    r3 = alice.post("/tasks", {**body, "maximum_budget": "0.02"}, headers=h)
    assert r3.status_code == 422 and r3.json()["error"]["code"] == "idempotency_key_reuse"
