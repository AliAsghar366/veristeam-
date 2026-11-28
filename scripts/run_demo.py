"""One command for testers: start the API on SQLite with the simulated chain and the demo accounts.

    python scripts/run_demo.py            # http://localhost:8000  (then: cd frontend && npm run dev)
    python scripts/run_demo.py --fresh    # delete the demo database first

Nothing here touches a real network or real keys. The simulated chain lives in memory, so the demo database is
recreated on every start: a database left over from an earlier run would describe escrows the new chain has never seen.
"""
from __future__ import annotations

import argparse
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--port", type=int, default=8000)
    p.add_argument("--db", default=str(ROOT / "veristream-demo.db"))
    p.add_argument("--keep", action="store_true", help="keep an existing demo database (in-flight escrows from the old run will not work)")
    p.add_argument("--fresh", action="store_true", help="(default behaviour, kept for clarity) start from an empty database")
    p.add_argument("--origin", default="http://localhost:3000", help="frontend origin allowed by CORS")
    args = p.parse_args()

    db = Path(args.db)
    if db.exists() and not args.keep:
        db.unlink()
    env = {
        **os.environ,
        "APP_ENV": "development", "CHAIN_MODE": "mock", "DEMO_ACCOUNTS": "true", "RUN_EVENT_LISTENER": "false",
        "DATABASE_URL": f"sqlite:///{db.as_posix()}", "CORS_ORIGINS": f'["{args.origin}"]',
        "CHAIN_CONFIRMATIONS": "1", "CHAIN_AUTO_SYNC": "true",
    }
    env.setdefault("JWT_SECRET", "demo-only-secret-demo-only-secret-demo-only-0001")
    subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], cwd=ROOT, env=env, check=True)
    print(f"\nVeriStream demo API on http://localhost:{args.port}  (docs: /docs). Demo sign-ins are listed on the login page.\n")
    subprocess.run([sys.executable, "-m", "uvicorn", "app.main:app", "--port", str(args.port)], cwd=ROOT, env=env, check=False)


if __name__ == "__main__":
    main()
