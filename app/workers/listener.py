"""Standalone blockchain listener + reconciliation loop:  python -m app.workers.listener"""
from __future__ import annotations

import logging
import signal
import threading
import time

from app.blockchain.event_listener import EventListener
from app.db import SessionLocal
from app.workers.tasks import expire_overdue_tasks, reconcile_escrows, reconcile_streams

log = logging.getLogger("listener")
RECONCILE_EVERY = 300


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    stop = threading.Event()
    signal.signal(signal.SIGTERM, lambda *_: stop.set())
    signal.signal(signal.SIGINT, lambda *_: stop.set())
    listener = EventListener()
    listener.start()
    last = 0.0
    while not stop.is_set():
        if time.monotonic() - last > RECONCILE_EVERY:
            try:
                with SessionLocal() as db:
                    log.info("reconcile escrows: %s", reconcile_escrows(db)["mismatches"] or "ok")
                    log.info("reconcile streams: %s", reconcile_streams(db)["mismatches"] or "ok")
                    expire_overdue_tasks(db)
            except Exception:
                log.exception("reconciliation failed")
            last = time.monotonic()
        stop.wait(5)
    listener.stop()


if __name__ == "__main__":
    main()
