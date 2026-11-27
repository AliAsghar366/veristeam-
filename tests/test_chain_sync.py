"""Event synchronization: confirmations, deduplication, reorgs and reconciliation."""
from app.blockchain.event_listener import ChainSync
from app.core.config import get_settings
from app.db import SessionLocal
from app.models.entities import ChainEvent, Escrow, Transaction
from tests.conftest import good_evidence, make_task


def _set_confirmations(monkeypatch, n):
    monkeypatch.setattr(get_settings(), "chain_confirmations", n)


def _escrow_ready(world):
    alice, bob, a, b = world
    task = bob.post(f"/tasks/{make_task(alice, a, b)['id']}/accept").json()
    esc = alice.post("/escrows", {"task_id": task["id"]}).json()
    return task, esc


def test_submitted_is_not_confirmed_until_enough_confirmations(world, chain, monkeypatch):
    _set_confirmations(monkeypatch, 3)
    alice, bob, a, b = world
    task, esc = _escrow_ready(world)
    r = alice.post(f"/escrows/{esc['id']}/fund")
    assert r.json()["escrow"]["status"] == "CREATED"  # submitted + pending, not yet confirmed
    assert r.json()["transaction"]["status"] == "pending"
    with SessionLocal() as db:
        ChainSync(db).run_until_idle(); db.commit()
    assert alice.get(f"/escrows/{esc['id']}").json()["status"] == "CREATED"
    chain.mine(3)
    with SessionLocal() as db:
        ChainSync(db).run_until_idle(); db.commit()
    got = alice.get(f"/escrows/{esc['id']}").json()
    assert got["status"] == "TASK_IN_PROGRESS"  # funded, then auto-started
    txs = alice.get(f"/transactions?escrow_id={esc['id']}").json()["items"]
    assert {t["transaction_type"] for t in txs} >= {"escrow_create", "escrow_fund", "escrow_start_task"}


def test_duplicate_event_delivery_is_ignored(world, chain):
    alice, bob, a, b = world
    task, esc = _escrow_ready(world)
    alice.post(f"/escrows/{esc['id']}/fund")
    with SessionLocal() as db:
        before = db.query(ChainEvent).count()
        sync = ChainSync(db)
        for raw in chain.get_events(0, chain.block_number()):  # re-deliver every log
            sync._ingest(raw)
        db.commit()
        assert db.query(ChainEvent).count() == before
        e = db.query(Escrow).first()
        assert e.released_amount == 0


def test_cursor_rescan_does_not_double_apply_payments(world, chain):
    alice, bob, a, b = world
    task, esc = _escrow_ready(world)
    alice.post(f"/escrows/{esc['id']}/fund")
    bob.post(f"/tasks/{task['id']}/complete", good_evidence(task))
    with SessionLocal() as db:
        from app.models.entities import SyncState

        db.get(SyncState, "last_block").value = -1  # force full rescan
        db.commit()
    with SessionLocal() as db:
        ChainSync(db).run_until_idle(); db.commit()
    e = alice.get(f"/escrows/{esc['id']}").json()
    assert e["released_amount"] == "0.01" and e["refunded_amount"] == "0" and e["status"] == "RELEASED"


def test_reorg_discards_unconfirmed_events(world, chain, monkeypatch):
    _set_confirmations(monkeypatch, 5)
    alice, bob, a, b = world
    task, esc = _escrow_ready(world)
    alice.post(f"/escrows/{esc['id']}/fund")
    with SessionLocal() as db:
        ChainSync(db).run_until_idle(); db.commit()
        pending = db.query(ChainEvent).filter_by(status="pending").count()
        assert pending > 0
    # the funding block is orphaned and its logs vanish
    fund_block = max(e.block_number for e in chain.get_events(0, 99) if e.event == "EscrowFunded")
    chain.reorg_from(fund_block)
    with SessionLocal() as db:
        ChainSync(db).run_until_idle(); db.commit()
        names = {e.event_name for e in db.query(ChainEvent).all()}
        assert "EscrowFunded" not in names
    assert alice.get(f"/escrows/{esc['id']}").json()["status"] == "CREATED"


def test_unknown_escrow_events_are_ignored(chain):
    from app.blockchain import contracts as C

    chain.send(C.ESCROW_MANAGER, "createEscrow", ["0x" + "ab" * 32, "0x" + "cd" * 32, "0x" + "11" * 20, "0x" + "22" * 20, "0x" + "00" * 20, 5, chain.now() + 3600, False])
    with SessionLocal() as db:
        assert ChainSync(db).run_until_idle() > 0
        db.commit()


def test_db_reconciles_with_chain_state(world, chain):
    from app.workers.tasks import reconcile_escrows

    alice, bob, a, b = world
    task, esc = _escrow_ready(world)
    alice.post(f"/escrows/{esc['id']}/fund")
    bob.post(f"/tasks/{task['id']}/complete", good_evidence(task))
    with SessionLocal() as db:
        report = reconcile_escrows(db)
    assert report["checked"] == 1 and report["mismatches"] == []
    with SessionLocal() as db:  # corrupt the DB: reconciliation must notice
        e = db.query(Escrow).first()
        e.released_amount = 1
        db.commit()
        report = reconcile_escrows(db)
        assert report["mismatches"] and "released" in report["mismatches"][0]["issues"][0]
