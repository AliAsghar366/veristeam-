import pytest
from starlette.websockets import WebSocketDisconnect

from tests.conftest import API, good_evidence, make_task


def test_ws_requires_auth(client):
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect(f"{API}/ws?token=bad"):
            pass


def test_ws_delivers_only_authorized_events(world, make_dev, client):
    alice, bob, a, b = world
    mallory = make_dev("mallory")
    with client.websocket_connect(f"{API}/ws?token={alice.token}") as wa, client.websocket_connect(
        f"{API}/ws?token={mallory.token}"
    ) as wm:
        task = bob.post(f"/tasks/{make_task(alice, a, b)['id']}/accept").json()
        esc = alice.post("/escrows", {"task_id": task["id"]}).json()
        alice.post(f"/escrows/{esc['id']}/fund")
        bob.post(f"/tasks/{task['id']}/complete", good_evidence(task))
        wa.send_text("ping")
        got = []
        while True:
            msg = wa.receive()
            if msg.get("text") == "pong":
                break
            import json

            got.append(json.loads(msg["text"]))
        types = [m["type"] for m in got]
        assert "escrow.created" in types and "verification.completed" in types and "escrow.released" in types
        assert all({"event_id", "type", "resource_id", "timestamp", "status", "sequence"} <= set(m) for m in got)
        seqs = [m["sequence"] for m in got]
        assert seqs == sorted(seqs)
        wm.send_text("ping")
        assert wm.receive()["text"] == "pong"  # mallory saw nothing before the pong
