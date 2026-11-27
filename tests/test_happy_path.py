from tests.conftest import good_evidence, make_task


def test_end_to_end_fixed_payment(world, chain):
    alice, bob, a, b = world
    task = make_task(alice, a, b)
    assert task["status"] == "requested"

    r = bob.post(f"/tasks/{task['id']}/accept")
    assert r.status_code == 200, r.text
    task = r.json()
    assert task["status"] == "accepted" and task["execution_id"]

    r = alice.post("/escrows", {"task_id": task["id"]})
    assert r.status_code == 201, r.text
    esc = r.json()
    assert esc["status"] == "CREATED" and esc["deposit_amount"] == "0.01"

    r = alice.post(f"/escrows/{esc['id']}/fund")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["escrow"]["status"] == "TASK_IN_PROGRESS"  # funded then auto-started (task accepted)
    assert body["transaction_request"]["value"] == str(10**16)

    r = bob.post(f"/tasks/{task['id']}/complete", good_evidence(task))
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["verification"]["status"] == "verified"
    assert out["task"]["status"] == "settled"

    esc = alice.get(f"/escrows/{esc['id']}").json()
    assert esc["status"] == "RELEASED"
    assert esc["released_amount"] == "0.01"
    assert chain.balances[b["wallet_address"]] == 10**16

    types = [e.type for e in __import__("app.websocket.manager", fromlist=["hub"]).hub.recent]
    for expected in ("escrow.created", "verification.completed", "escrow.released", "transaction.confirmed"):
        assert expected in types
