"""Operational CLI:  python -m app.cli promote-admin you@example.com | reconcile | sync-once | seed-demo"""
from __future__ import annotations

import argparse
import json

from sqlalchemy import select

from app.db import SessionLocal
from app.models.entities import User
from app.models.enums import Role


def main() -> None:
    p = argparse.ArgumentParser(prog="veristream")
    sub = p.add_subparsers(dest="cmd", required=True)
    pa = sub.add_parser("promote-admin", help="grant the admin role to an existing account")
    pa.add_argument("email")
    sub.add_parser("reconcile", help="compare DB escrows/streams with chain + ledger state")
    sub.add_parser("sync-once", help="run one blockchain event synchronization pass")
    sub.add_parser("seed-demo", help="create the demo accounts and agents (simulated chain only; the API also does this on start when DEMO_ACCOUNTS=true)")
    args = p.parse_args()

    with SessionLocal() as db:
        if args.cmd == "promote-admin":
            user = db.scalar(select(User).where(User.email == args.email.lower()))
            if not user:
                raise SystemExit("no such user")
            user.role = Role.admin.value
            db.commit()
            print(f"{user.email} is now admin")
        elif args.cmd == "reconcile":
            from app.workers.tasks import reconcile_escrows, reconcile_streams

            print(json.dumps({"escrows": reconcile_escrows(db), "streams": reconcile_streams(db)}, indent=2))
        elif args.cmd == "seed-demo":
            from app.demo import ensure_demo

            for a in ensure_demo(db):
                print(f"{a['persona']:<9} {a['email']:<28} role={a['role']}")
            print("password: DEMO_PASSWORD (default in app/core/config.py)")
        elif args.cmd == "sync-once":
            from app.blockchain.event_listener import ChainSync

            n = ChainSync(db).run_until_idle()
            db.commit()
            print(f"applied {n} events")


if __name__ == "__main__":
    main()
