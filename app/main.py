from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.api.routes import account, agents, analytics, auth, escrows, meta, realtime, streams, tasks, verifications
from app.core.config import get_settings
from app.core.errors import install_error_handlers
from app.core.rate_limit import RateLimitMiddleware
from app.db import engine
from app.websocket.manager import hub

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


def _seed_demo() -> None:
    """Create the demo accounts (DEMO_ACCOUNTS=true). A failure here must not stop the API from starting."""
    from app.db import SessionLocal
    from app.demo import ensure_demo

    try:
        with SessionLocal() as db:
            ensure_demo(db)
    except Exception:
        logging.getLogger("veristream.demo").exception("demo accounts could not be created (run `alembic upgrade head` first?)")


@asynccontextmanager
async def lifespan(app: FastAPI):
    hub.loop = asyncio.get_running_loop()
    listener = None
    if get_settings().demo_accounts:
        _seed_demo()
    if get_settings().run_event_listener:
        from app.blockchain.event_listener import EventListener

        listener = EventListener()
        listener.start()
    yield
    if listener:
        listener.stop()


def create_app() -> FastAPI:
    s = get_settings()
    app = FastAPI(
        title=s.app_name,
        version="1.0.0",
        description="VeriStream backend: agent identity, orchestration, escrow, micropayment accounting and verification. "
        "Pay as agents work. Trust what agents deliver.",
        lifespan=lifespan,
    )
    app.add_middleware(RateLimitMiddleware)
    app.add_middleware(
        CORSMiddleware, allow_origins=s.cors_origins, allow_credentials=True,
        allow_methods=["*"], allow_headers=["*"], expose_headers=["Idempotency-Replayed", "Retry-After"],
    )
    install_error_handlers(app)
    for r in (auth, agents, tasks, escrows, streams, verifications, analytics, meta, account, realtime):
        app.include_router(r.router, prefix=s.api_prefix)

    @app.get("/health", tags=["Ops"])
    def health():
        return {"status": "ok"}

    @app.get("/ready", tags=["Ops"])
    def ready():
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        from app.blockchain.client import get_chain_client

        try:
            head = get_chain_client().block_number()
            chain = {"ok": True, "block": head}
        except Exception as exc:
            chain = {"ok": False, "error": str(exc)}
        return {"status": "ready" if chain["ok"] else "degraded", "database": "ok", "chain": chain}

    return app


app = create_app()
