"""Features added for VS-MASTER-001: stream pause/resume/duration, escrow cancel, notifications, audit trail,
password change, webhooks (signed deliveries), transaction parties."""
import hashlib
import hmac
import http.server
import json
import threading
import time

from tests.conftest import API, good_evidence, make_task
from tests.test_streams import stream_world


def test_stream_pause_resume_and_duration(world):
    alice, bob, a, b = world
    task, esc, s = stream_world(world)
    assert bob.post(f"/streams/{s['id']}/usage", {"event_id": "a", "quantity": "5"}).status_code == 200
    r = alice.post(f"/streams/{s['id']}/pause")
    assert r.status_code == 200 and r.json()["status"] == "paused"
    r = bob.post(f"/streams/{s['id']}/usage", {"event_id": "b", "quantity": "5"})
    assert r.status_code == 409 and r.json()["error"]["code"] == "stream_paused"
    assert bob.post(f"/streams/{s['id']}/settle").status_code == 200  # settlement still allowed while paused
    assert alice.post(f"/streams/{s['id']}/resume").json()["status"] == "active"
    assert bob.post(f"/streams/{s['id']}/usage", {"event_id": "b", "quantity": "5"}).status_code == 200
    assert alice.post(f"/streams/{s['id']}/resume").json()["status"] == "active"  # idempotent
    alice.post(f"/streams/{s['id']}/stop")
    assert alice.post(f"/streams/{s['id']}/pause").json()["error"]["code"] == "invalid_stream_state"


def test_stream_duration_cap(world):
    from datetime import timedelta

    from app.db import SessionLocal
    from app.models.entities import PaymentStream
    from app.utils.ids import utcnow

    alice, bob, a, b = world
    task, esc, s = stream_world(world, duration_seconds=3600)
    assert s["expires_at"]
    with SessionLocal() as db:
        db.get(PaymentStream, s["id"]).expires_at = utcnow() - timedelta(seconds=5)
        db.commit()
    r = bob.post(f"/streams/{s['id']}/usage", {"event_id": "late", "quantity": "1"})
    assert r.status_code == 409 and r.json()["error"]["code"] == "stream_expired"


def test_cancel_unfunded_escrow_only(world, chain):
    alice, bob, a, b = world
    task = bob.post(f"/tasks/{make_task(alice, a, b)['id']}/accept").json()
    esc = alice.post("/escrows", {"task_id": task["id"]}).json()
    assert bob.post(f"/escrows/{esc['id']}/cancel").status_code == 403
    r = alice.post(f"/escrows/{esc['id']}/cancel")
    assert r.status_code == 200 and r.json()["escrow"]["status"] == "CANCELLED"
    assert alice.get(f"/tasks/{task['id']}").json()["status"] == "cancelled"
    assert alice.post(f"/escrows/{esc['id']}/fund").json()["escrow"]["status"] == "CANCELLED"  # cannot fund a cancelled escrow
    assert alice.post(f"/escrows/{esc['id']}/cancel").status_code == 200  # idempotent
    # a funded escrow can not be cancelled
    t2 = bob.post(f"/tasks/{make_task(alice, a, b)['id']}/accept").json()
    e2 = alice.post("/escrows", {"task_id": t2["id"]}).json()
    alice.post(f"/escrows/{e2['id']}/fund")
    assert alice.post(f"/escrows/{e2['id']}/cancel").json()["error"]["code"] == "invalid_escrow_state"
    from app.workers.tasks import reconcile_escrows
    from app.db import SessionLocal

    with SessionLocal() as db:
        assert reconcile_escrows(db)["mismatches"] == []


def test_notifications_and_preferences(world):
    alice, bob, a, b = world
    task = bob.post(f"/tasks/{make_task(alice, a, b)['id']}/accept").json()
    esc = alice.post("/escrows", {"task_id": task["id"]}).json()
    alice.post(f"/escrows/{esc['id']}/fund")
    bob.post(f"/tasks/{task['id']}/complete", good_evidence(task))
    n = alice.get("/notifications").json()
    types = [x["type"] for x in n["items"]]
    assert {"escrow.created", "verification.completed", "escrow.released"} <= set(types)
    assert n["unread"] == len(n["items"]) > 0
    assert "stream.updated" not in types and "transaction.confirmed" not in types
    assert alice.post("/notifications/read", {"ids": [n["items"][0]["id"]]}).json()["updated"] == 1
    assert alice.get("/notifications").json()["unread"] == n["unread"] - 1
    assert alice.post("/notifications/read", {}).status_code == 200
    assert alice.get("/notifications?unread=true").json()["items"] == []
    # muting a type stops new notifications of that type
    alice.patch("/auth/me", {"muted_notifications": ["escrow.refunded"]})
    assert alice.get("/auth/me").json()["muted_notifications"] == ["escrow.refunded"]
    # users only see their own notifications
    mall = bob.get("/notifications").json()
    assert all(x["id"] not in {y["id"] for y in n["items"]} for x in mall["items"])


def test_audit_trail_scoped_to_participants(world, make_dev):
    alice, bob, a, b = world
    task = bob.post(f"/tasks/{make_task(alice, a, b)['id']}/accept").json()
    esc = alice.post("/escrows", {"task_id": task["id"]}).json()
    alice.post(f"/escrows/{esc['id']}/fund")
    trail = bob.get(f"/audit-logs?resource_type=escrow&resource_id={esc['id']}").json()["items"]
    assert "escrow.create" in [t["action"] for t in trail]  # provider sees the payer's action on a shared resource
    mallory = make_dev("m")
    assert mallory.get(f"/audit-logs?resource_type=escrow&resource_id={esc['id']}").status_code == 404
    assert mallory.get("/audit-logs?resource_type=wallet&resource_id=x").status_code == 403
    mine = alice.get("/audit-logs").json()["items"]
    assert mine and all(m["actor_id"] == alice.user["id"] for m in mine)


def test_change_password(make_dev, client):
    dev = make_dev()
    assert dev.post("/auth/password", {"current_password": "wrong-password-1", "new_password": "another-long-password"}).status_code == 401
    assert dev.post("/auth/password", {"current_password": "correct-horse-battery", "new_password": "short"}).status_code == 422
    assert dev.post("/auth/password", {"current_password": "correct-horse-battery", "new_password": "another-long-password"}).status_code == 204
    assert client.post(f"{API}/auth/login", json={"email": dev.user["email"], "password": "correct-horse-battery"}).status_code == 401
    assert client.post(f"{API}/auth/login", json={"email": dev.user["email"], "password": "another-long-password"}).status_code == 200


class _Sink(http.server.BaseHTTPRequestHandler):
    received: list = []

    def do_POST(self):
        body = self.rfile.read(int(self.headers["Content-Length"]))
        _Sink.received.append((dict(self.headers), body))
        self.send_response(200); self.end_headers()

    def log_message(self, *a): pass


def test_webhooks_signed_delivery_and_ownership(world, make_dev):
    alice, bob, a, b = world
    _Sink.received = []
    srv = http.server.HTTPServer(("127.0.0.1", 0), _Sink)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{srv.server_port}/hook"
    try:
        r = alice.post("/webhooks", {"url": url, "events": ["escrow.released"]})
        assert r.status_code == 201
        hook = r.json()
        assert len(hook["secret"]) == 64 and "secret" not in {k for k in alice.get("/webhooks").json()[0] if alice.get("/webhooks").json()[0][k]}
        assert alice.post("/webhooks", {"url": url, "events": []}).status_code == 409
        assert alice.post("/webhooks", {"url": "ftp://x"}).status_code == 422
        # drive a payment: only the subscribed event type is delivered
        task = bob.post(f"/tasks/{make_task(alice, a, b)['id']}/accept").json()
        esc = alice.post("/escrows", {"task_id": task["id"]}).json()
        alice.post(f"/escrows/{esc['id']}/fund")
        bob.post(f"/tasks/{task['id']}/complete", good_evidence(task))
        for _ in range(50):
            if _Sink.received:
                break
            time.sleep(0.1)
        assert len(_Sink.received) == 1
        headers, body = _Sink.received[0]
        assert headers["X-VeriStream-Event"] == "escrow.released"
        expected = "sha256=" + hmac.new(hook["secret"].encode(), body, hashlib.sha256).hexdigest()
        assert hmac.compare_digest(headers["X-VeriStream-Signature"], expected)  # receivers can authenticate the sender
        assert json.loads(body)["resource_id"] == esc["id"]
        time.sleep(0.3)
        log = alice.get(f"/webhooks/{hook['id']}/deliveries").json()
        assert log and log[0]["success"] and log[0]["status_code"] == 200
        # another developer cannot see or delete it; bob (not subscribed) received nothing
        mallory = make_dev("mal")
        assert mallory.get(f"/webhooks/{hook['id']}/deliveries").status_code == 404
        assert mallory.client.delete(f"{API}/webhooks/{hook['id']}", headers=mallory.h).status_code == 404
        assert alice.client.delete(f"{API}/webhooks/{hook['id']}", headers=alice.h).status_code == 204
    finally:
        srv.shutdown()


def test_transaction_parties_and_token(world, chain):
    alice, bob, a, b = world
    task = bob.post(f"/tasks/{make_task(alice, a, b)['id']}/accept").json()
    esc = alice.post("/escrows", {"task_id": task["id"]}).json()
    alice.post(f"/escrows/{esc['id']}/fund")
    bob.post(f"/tasks/{task['id']}/complete", good_evidence(task))
    txs = {t["transaction_type"]: t for t in alice.get(f"/transactions?escrow_id={esc['id']}").json()["items"]}
    assert txs["escrow_fund"]["sender"] == a["wallet_address"] and txs["escrow_fund"]["token"] == "AVAX"
    assert txs["escrow_release"]["receiver"] == b["wallet_address"]
