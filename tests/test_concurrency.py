"""Row-level locking guarantees (meaningful on PostgreSQL; SQLite serializes writers anyway)."""
from concurrent.futures import ThreadPoolExecutor

import pytest

from app.db import engine
from tests.test_streams import stream_world


@pytest.mark.skipif(engine.dialect.name != "postgresql", reason="requires PostgreSQL row locks")
def test_parallel_usage_never_exceeds_limit_and_dedupes(world):
    alice, bob, a, b = world
    _, _, s = stream_world(world, limit="0.001")  # 10 units at 0.0001
    # every worker uses its own unique event id: exactly 10 of 25 requests of 1 unit may succeed
    def hit(i):
        return bob.post(f"/streams/{s['id']}/usage", {"event_id": f"p{i}", "quantity": "1"}).status_code

    with ThreadPoolExecutor(12) as pool:
        codes = list(pool.map(hit, range(25)))
    assert codes.count(200) == 10 and codes.count(409) == 15
    st = alice.get(f"/streams/{s['id']}").json()
    assert st["consumed_amount"] == "0.001" and alice.get(f"/streams/{s['id']}/reconcile").json()["ok"]


@pytest.mark.skipif(engine.dialect.name != "postgresql", reason="requires PostgreSQL row locks")
def test_parallel_duplicate_event_counted_once(world):
    alice, bob, a, b = world
    _, _, s = stream_world(world)
    with ThreadPoolExecutor(8) as pool:
        res = list(pool.map(lambda _: bob.post(f"/streams/{s['id']}/usage", {"event_id": "same", "quantity": "5"}), range(8)))
    assert all(r.status_code == 200 for r in res)
    assert sum(1 for r in res if not r.json()["duplicate"]) == 1
    assert alice.get(f"/streams/{s['id']}").json()["consumed_amount"] == "0.0005"
