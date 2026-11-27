from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from starlette.concurrency import run_in_threadpool

from app.api.dependencies import resolve_principal
from app.core.errors import AppError
from app.db import SessionLocal
from app.websocket.manager import hub

router = APIRouter(tags=["Realtime"])


def _auth(token: str | None, api_key: str | None):
    with SessionLocal() as db:
        return resolve_principal(db, f"Bearer {token}" if token else None, api_key)


@router.websocket("/ws")
async def ws_endpoint(ws: WebSocket, token: str | None = None, api_key: str | None = None):
    """Subscribe to live events (agent.status_changed, stream.*, escrow.*, verification.completed,
    transaction.*). Authenticate with `?token=<JWT>` or `?api_key=<agent key>`; you only receive
    events for resources you participate in."""
    try:
        principal = await run_in_threadpool(_auth, token, api_key)
    except AppError:
        await ws.close(code=4401)
        return
    await hub.connect(ws, principal.user_id, principal.is_admin, principal.agent_id)
    try:
        while True:
            msg = await ws.receive_text()
            if msg == "ping":
                await ws.send_text("pong")
    except WebSocketDisconnect:
        pass
    finally:
        hub.disconnect(ws)
