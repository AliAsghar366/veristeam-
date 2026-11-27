# Backend technical documentation

FastAPI + SQLAlchemy 2 + Alembic + PostgreSQL (SQLite for local tests). Modules under `app/`:

| Module | Responsibility |
|---|---|
| `api/routes` | Auth, agents, tasks/services, escrows (+disputes, cancel, transactions), streams, verifications, analytics, meta, account (notifications, audit, webhooks, password), WebSocket |
| `core` | Settings, security (scrypt, JWT, hashed API keys, wallet signatures), permissions, error contract, idempotency, rate limiting (in-process or Redis) |
| `services` | Business rules: agent, task, escrow, payment (streams/ledger), verification, settlement, dispute, notification, webhook, analytics, audit, chain submission |
| `verification/engine.py` | Deterministic validators; TEE / zkTLS are future methods behind the same seam |
| `blockchain` | `Web3ChainClient`, `MockChainClient`, ABIs, event listener (confirmations, dedupe, reorg handling) |
| `agents` | Reference consumer/provider agents and an orchestrator driven through the public API |
| `workers` | Reconciliation, listener loop, overdue-task expiry |

Operational CLI: `python -m app.cli promote-admin|reconcile|sync-once`. Idempotent writes: send `Idempotency-Key`. Money: integer base units (`NUMERIC(78,0)`), decimal strings at the API, floats rejected.
