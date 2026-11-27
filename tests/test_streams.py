from tests.conftest import API, future, make_task


def stream_world(world, limit="0.01", deposit="0.02", **stream_kw):
    alice, bob, a, b = world
    task = make_task(alice, a, b, maximum_budget=deposit, payment_mode="stream")
    task = bob.post(f"/tasks/{task['id']}/accept").json()
    esc = alice.post("/escrows", {"task_id": task["id"]}).json()
    alice.post(f"/escrows/{esc['id']}/fund")
    body = {"escrow_id": esc["id"], "authorized_limit": limit, "unit": "second", "rate": "0.0001", **stream_kw}
    r = alice.post("/streams", body)
    assert r.status_code == 201, r.text
    return task, esc, r.json()


def test_usage_accounting_matches_spec_example(world):
    alice, bob, a, b = world
    task, esc, s = stream_world(world, limit="10", deposit="10", rate="0.001")
    r = bob.post(f"/streams/{s['id']}/usage", {"event_id": "e1", "quantity": "120"})
    assert r.status_code == 200, r.text
    st = r.json()["stream"]
    assert st["consumed_amount"] == "0.12" and st["remaining_amount"] == "9.88"
    assert r.json()["amount"] == "0.12" and r.json()["duplicate"] is False


def test_duplicate_usage_event_is_idempotent(world):
    alice, bob, a, b = world
    task, esc, s = stream_world(world)
    r1 = bob.post(f"/streams/{s['id']}/usage", {"event_id": "dup", "quantity": "10"}).json()
    r2 = bob.post(f"/streams/{s['id']}/usage", {"event_id": "dup", "quantity": "10"}).json()
    assert r2["duplicate"] is True
    assert r2["stream"]["consumed_amount"] == r1["stream"]["consumed_amount"] == "0.001"
    ledger = alice.get(f"/streams/{s['id']}/ledger").json()
    assert ledger["total"] == 1


def test_limit_is_enforced_without_partial_spend(world):
    alice, bob, a, b = world
    task, esc, s = stream_world(world, limit="0.001")  # 10 seconds at 0.0001
    assert bob.post(f"/streams/{s['id']}/usage", {"event_id": "a", "quantity": "6"}).status_code == 200
    r = bob.post(f"/streams/{s['id']}/usage", {"event_id": "b", "quantity": "6"})
    assert r.status_code == 409 and r.json()["error"]["code"] == "limit_exceeded"
    assert alice.get(f"/streams/{s['id']}").json()["consumed_amount"] == "0.0006"
    r = bob.post(f"/streams/{s['id']}/usage", {"event_id": "c", "quantity": "4"})
    assert r.json()["stream"]["status"] == "limit_reached"
    assert bob.post(f"/streams/{s['id']}/usage", {"event_id": "d", "quantity": "1"}).status_code == 409


def test_checkpoint_settlement_pays_provider_and_stop_refunds_remainder(world, chain):
    alice, bob, a, b = world
    task, esc, s = stream_world(world)
    bob.post(f"/streams/{s['id']}/usage", {"event_id": "u1", "quantity": "50"})  # 0.005
    r = bob.post(f"/streams/{s['id']}/settle")
    assert r.status_code == 200, r.text
    assert r.json()["stream"]["settled_amount"] == "0.005" and r.json()["stream"]["settlement_nonce"] == 1
    assert chain.balances[b["wallet_address"]] == 5 * 10**15
    # nothing new to settle -> duplicate settlement rejected
    assert bob.post(f"/streams/{s['id']}/settle").json()["error"]["code"] == "nothing_to_settle"
    bob.post(f"/streams/{s['id']}/usage", {"event_id": "u2", "quantity": "20"})  # +0.002
    r = alice.post(f"/streams/{s['id']}/stop")
    assert r.status_code == 200 and r.json()["stream"]["status"] == "stopped"
    assert chain.balances[b["wallet_address"]] == 7 * 10**15  # final settlement on stop
    assert bob.post(f"/streams/{s['id']}/usage", {"event_id": "u3", "quantity": "1"}).status_code == 409
    rec = alice.get(f"/streams/{s['id']}/reconcile").json()
    assert rec["ok"], rec
    ledger = alice.get(f"/streams/{s['id']}/ledger").json()["items"]
    assert [e["event_type"] for e in ledger] == ["usage", "settlement", "usage", "settlement"]


def test_unused_escrow_returned_on_release(world, chain):
    from tests.conftest import good_evidence

    alice, bob, a, b = world
    task, esc, s = stream_world(world, limit="0.01", deposit="0.02")
    bob.post(f"/streams/{s['id']}/usage", {"event_id": "u1", "quantity": "30"})  # 0.003
    alice.post(f"/streams/{s['id']}/stop")
    r = bob.post(f"/tasks/{task['id']}/complete", good_evidence(task))
    assert r.json()["task"]["status"] == "settled", r.text
    e = alice.get(f"/escrows/{esc['id']}").json()
    assert e["status"] == "RELEASED" and e["released_amount"] == "0.003" and e["refunded_amount"] == "0.017"
    assert chain.balances[b["wallet_address"]] == 3 * 10**15
    assert chain.balances[a["wallet_address"]] == 17 * 10**15  # total conserved: 0.02


def test_stream_cannot_over_allocate_escrow(world):
    alice, bob, a, b = world
    task, esc, s = stream_world(world, limit="0.015", deposit="0.02")
    r = alice.post("/streams", {"escrow_id": esc["id"], "authorized_limit": "0.01", "rate": "0.0001"})
    assert r.status_code == 409 and r.json()["error"]["code"] == "over_escrow"


def test_resource_based_billing(world):
    alice, bob, a, b = world
    task, esc, s = stream_world(world, rate=None, unit_prices={"tokens": "0.000001", "calls": "0.0005"})
    r = bob.post(f"/streams/{s['id']}/usage", {"event_id": "r1", "resources": {"tokens": "1000", "calls": "2"}})
    assert r.status_code == 200, r.text
    assert r.json()["amount"] == "0.002"
    assert bob.post(f"/streams/{s['id']}/usage", {"event_id": "r2", "resources": {"gpu": "1"}}).status_code == 422
    assert bob.post(f"/streams/{s['id']}/usage", {"event_id": "r3", "quantity": 1.5}).status_code == 422


def test_stream_requires_stream_mode_escrow_and_authorization(world, make_dev):
    alice, bob, a, b = world
    task = bob.post(f"/tasks/{make_task(alice, a, b)['id']}/accept").json()  # fixed mode
    esc = alice.post("/escrows", {"task_id": task["id"]}).json()
    alice.post(f"/escrows/{esc['id']}/fund")
    assert alice.post("/streams", {"escrow_id": esc["id"], "authorized_limit": "0.001", "rate": "0.0001"}).json()["error"]["code"] == "not_stream_escrow"
    t2, e2, s = stream_world(world)
    mallory = make_dev("mal")
    assert mallory.post(f"/streams/{s['id']}/usage", {"event_id": "x", "quantity": "1"}).status_code == 403
    assert mallory.get(f"/streams/{s['id']}").status_code == 404


def test_ledger_is_append_only(world):
    import pytest

    from app.db import SessionLocal
    from app.models.entities import PaymentLedger

    alice, bob, a, b = world
    task, esc, s = stream_world(world)
    bob.post(f"/streams/{s['id']}/usage", {"event_id": "u1", "quantity": "1"})
    with SessionLocal() as db:
        row = db.query(PaymentLedger).first()
        row.amount = 1
        with pytest.raises(RuntimeError):
            db.flush()
        db.rollback()
        db.delete(db.query(PaymentLedger).first())
        with pytest.raises(RuntimeError):
            db.flush()
