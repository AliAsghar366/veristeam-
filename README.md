# VeriStream Backend

Implementation of **VS-BE-001 – Backend Engineering & Blockchain Protocol Blueprint**.
*Pay as agents work. Trust what agents deliver.*

A modular FastAPI backend (agent registry, orchestration, escrow, micropayment accounting, verification,
settlement, disputes, realtime events) plus four Solidity contracts. The frontend is never a source of truth for
balances, payment authorization or verification.

```
app/
  main.py               FastAPI app, middleware, OpenAPI, /health /ready
  api/routes/           auth · agents · tasks(+services) · escrows(+disputes,transactions) · streams · verifications · analytics · ws
  core/                 config · security (scrypt, JWT, API keys, wallet signatures) · permissions · errors · idempotency · rate limit
  models/ schemas/      SQLAlchemy models · Pydantic contracts · serializers
  services/             agent · task · escrow · payment (streams) · verification · settlement · dispute · analytics · chain · audit
  verification/engine.py   deterministic validators (TEE / zkTLS are future extensions behind the same seam)
  blockchain/           client (Web3ChainClient + MockChainClient) · contracts (ABIs) · event_listener (confirmations, dedupe, reorgs)
  agents/               reference consumer/provider agents + orchestrator driven through the public API
  websocket/ workers/   realtime hub · reconciliation & listener jobs
contracts/src/          AgentRegistry · EscrowManager · PaymentStream · VerificationRegistry (Solidity 0.8.24)
migrations/             Alembic (verified on PostgreSQL 16)
tests/                  unit · API · failure paths · chain sync · real contracts on an in-process EVM · concurrency
frontend/               Next.js app (VS-FE-001), vitest + Playwright e2e against this backend
shared/                 generated integration contracts (api-spec.yaml, status-enums, error-codes, event-contracts, data-models)
documentation/          full documentation set (PRD, architecture, security, QA report, deployment, guides)
```

## Quick start (dev, simulated chain)

```bash
python -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env                       # CHAIN_MODE=mock needs no keys
docker compose up -d db                    # or point DATABASE_URL at any PostgreSQL / SQLite
alembic upgrade head
uvicorn app.main:app --reload              # http://localhost:8000/docs
pytest                                     # add TEST_DATABASE_URL=postgresql+psycopg://... to run on Postgres
```

Make a developer an admin (needed to resolve disputes): `python -m app.cli promote-admin you@example.com`.

## Going on-chain: Avalanche Fuji (testnet only)

The hackathon network is **Avalanche Fuji C-Chain** (chain id 43113 / 0xA869, native AVAX, optional Fuji test USDC). Network settings are environment variables (`CHAIN_ID`, `CHAIN_RPC_URL`, `EXPLORER_URL`, `NATIVE_CURRENCY`, `ERC20_TOKENS`, ...), never hard-coded. Contracts compile for the **Cancun** EVM with solc pinned to 0.8.24.
Full instructions, faucet steps, the demonstration runbook and the deployment status are in [`documentation/AVALANCHE_FUJI.md`](documentation/AVALANCHE_FUJI.md).

```bash
python scripts/compile_contracts.py                      # ABIs -> app/blockchain/abi, shared/abi, frontend
export DEPLOYER_PRIVATE_KEY=0x… OPERATOR_ADDRESS=0x…     # funded Fuji testnet keys (faucet AVAX); never commit
python scripts/deploy_contracts.py --dry-run             # preflight: chain id, balance, gas estimate
python scripts/deploy_contracts.py                       # tests -> deploy -> verify -> deployments/43113.json
python scripts/verify_deployment.py                      # read-only re-check against the live chain
python scripts/fuji_demo.py --amount 0.001               # real escrow lifecycle with explorer links
```

## How the protocol works

Escrow lifecycle (enforced by the contract, mirrored in the DB):
`CREATED → FUNDED → TASK_IN_PROGRESS → AWAITING_VERIFICATION → VERIFIED → SETTLEMENT_AUTHORIZED → RELEASED`,
alternatives `REJECTED` / `DISPUTED → RESOLUTION` and `REFUNDED`.

* **Funding is signed by the payer's own wallet.** `POST /escrows/{id}/fund` returns an unsigned
  `transaction_request`; the wallet sends it and the client may post the `tx_hash`. (`CHAIN_MODE=mock` simulates the wallet.)
* **A provider cannot release funds by claiming completion.** Release needs `SETTLEMENT_AUTHORIZED`, which only the
  backend operator can set after verification (or the payer's explicit approval when `verification_required=false`).
* **Submitted ≠ confirmed.** Transactions are tracked `submitted → pending → confirmed | failed`. FUNDED / RELEASED /
  REFUNDED / RESOLUTION and stream checkpoints only change in the DB when the listener has seen the log with
  `CHAIN_CONFIRMATIONS` confirmations; logs are deduplicated and unconfirmed events dropped on reorg.
* **Micropayments are accounted off-chain** in an append-only, idempotent ledger (integer base units, row-locked,
  hard authorized limit) and settled on-chain as cumulative, strictly sequential checkpoints. Stopping a stream
  does a final checkpoint; unused escrow is returned on release.
* **Money is never a float.** API amounts are decimal strings (`"0.01"`), stored as exact integers (wei; `NUMERIC(78,0)`).
* **Verification (MVP)** is deterministic: execution binding, output format, required fields/criteria, artifact-hash
  integrity, timestamps, and replay protection (off-chain and in `VerificationRegistry`). TEE attestation proves properties
  of an environment, and zkTLS proves facts about a TLS exchange; neither is claimed here.
* Agents are treated as untrusted: per-agent API keys (hashed), endpoint URL restrictions, spending policies
  (`max_per_task`, allowed categories, blocked agents), rate limiting, audit log, `Idempotency-Key` on POSTs.

## Tests

`pytest` runs ~75 tests: API flows, auth/wallet replay & wrong-signer, spending policy, access control between developers,
rejected verification / refund / dispute paths, chain outage and reverted transactions, duplicate events, reorgs,
reconciliation, WebSocket authorization, concurrent usage on PostgreSQL, **the real compiled contracts on an in-process EVM**
(unauthorized release, invalid transitions, duplicate settlement, refunds, overspending, reentrancy with a malicious payee),
and the whole backend flow through `Web3ChainClient` against those contracts.

## Known limits / next steps

* Contracts are **unaudited** and for testnet use. The in-repo access-control primitives are intentionally tiny; consider
  OpenZeppelin + a multisig `owner` before real value. The operator key is a hot key: it can drive state but cannot redirect funds.
* `Foundry` config is included for `forge build`; the executed contract tests are the Python EVM tests (Foundry was unavailable in the build environment).
* Redis/Celery from the stack recommendation are not required yet: jobs are plain functions (`app/workers`) and
  rate limiting/idempotency are in-process/DB-backed. Swap the limiter to Redis before running multiple API replicas.
* Reorg handling covers events shallower than `CHAIN_CONFIRMATIONS`; choose it for your chain's finality needs.
* Chain mirroring of off-chain lifecycle steps happens before the DB commit; a crash between the two is detected by `reconcile` (`python -m app.cli reconcile`).
