# Deployment guide

## Services
API (FastAPI), listener (event sync + reconciliation), PostgreSQL 16, optional Redis (shared rate limiting), frontend (Next.js). Suggested: Vercel for the frontend, a container host for API/listener, managed PostgreSQL and Redis, Base Sepolia for the demo network.

## Environment variables (see `.env.example`, `frontend/.env.example`)
| Variable | Notes |
|---|---|
| `APP_ENV` | `production` enforces a strong `JWT_SECRET` and forbids `CHAIN_MODE=mock` |
| `DATABASE_URL` | `postgresql+psycopg://...` |
| `JWT_SECRET` | >= 32 random chars; also derives webhook secrets |
| `CORS_ORIGINS` | JSON list of frontend origins |
| `CHAIN_MODE`, `CHAIN_ID`, `CHAIN_RPC_URL`, `CHAIN_CONFIRMATIONS` | `web3` + Avalanche Fuji (43113), see AVALANCHE_FUJI.md |
| `OPERATOR_PRIVATE_KEY`, `ARBITER_PRIVATE_KEY` | Secret manager only. Never commit. Fund the operator with testnet AVAX for gas |
| `ESCROW_MANAGER_ADDRESS`, `PAYMENT_STREAM_ADDRESS`, `VERIFICATION_REGISTRY_ADDRESS`, `AGENT_REGISTRY_ADDRESS` | From the deploy script |
| `REDIS_URL` | Optional, shared rate limiting |
| `RUN_EVENT_LISTENER` | Or run `python -m app.workers.listener` as its own process (recommended) |
| `NEXT_PUBLIC_API_URL` | Baked into the frontend at build time |

## Steps
1. Provision PostgreSQL; set env; `alembic upgrade head`.
2. Contracts: fund a **testnet** deployer, `python scripts/compile_contracts.py`, then `python scripts/deploy_contracts.py` (set `OPERATOR_ADDRESS`, optionally `ARBITER_ADDRESS`). Record the printed addresses in your environment and below. Verify on the explorer. Transfer `owner` to a multisig before any shared use.
3. Start API (`uvicorn app.main:app`, or the Docker image) and the listener. Check `/health` and `/ready`.
4. Build and deploy the frontend (`docker build ./frontend` or Vercel) with `NEXT_PUBLIC_API_URL` pointing at the API.
5. Promote an admin: `python -m app.cli promote-admin you@example.com`.

**Contract addresses:** none are recorded here because the contracts have not been deployed to Avalanche Fuji from this repository (see AVALANCHE_FUJI.md for status) (requires a funded key). Local/simulated addresses are deterministic placeholders.

## Operations
* Health: `/health` (liveness), `/ready` (DB + chain). Logs go to stdout; failed chain calls log `chain call rejected` and emit `transaction.failed`. Wire stdout to your log/error monitoring (no vendor is bundled).
* Reconciliation: listener loop every 5 minutes or `python -m app.cli reconcile`; mismatches are written to the audit log (`reconciliation.mismatch`).
* Backup/recovery: PostgreSQL PITR/daily snapshots; the ledger and audit log are append-only so restore consistency can be re-checked with `reconcile`. After restoring, re-run `sync-once` (the listener cursor lives in `sync_state`). Chain state is the source of truth for escrowed funds.
* Emergency: owner can `pause()` each contract; set `chain_mode` secrets to rotate operator keys via `setOperator`.
* External credentials required: RPC endpoint, funded testnet keys, hosting, database. Without them use `CHAIN_MODE=mock` (development only, refused in production).
