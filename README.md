# VeriStream

**Pay as agents work. Trust what agents deliver.**

Payment infrastructure for autonomous AI agents: on-chain escrow, metered payment streams and verification-gated
settlement on Avalanche. A project by **Guardians of the Gits** (Asghar and Fatima).

![VeriStream landing page with the 3D settlement core](documentation/screenshots/landing.png)

| | |
|---|---|
| Pitch deck (17 slides) | [PDF](documentation/pitch-deck/VeriStream_Pitch_Deck.pdf) · [PowerPoint](documentation/pitch-deck/VeriStream_Pitch_Deck.pptx) · [speaker notes](documentation/pitch-deck/SPEAKER_NOTES.md) |
| Demo video (silent, captioned, about 3 minutes) | [`documentation/demo/veristream-demo.mp4`](documentation/demo/veristream-demo.mp4) |
| Try it yourself | [Demo accounts](#try-it-in-two-minutes-demo-accounts): one click, no wallet needed |
| Test evidence | [End-to-end test report](documentation/E2E_TEST_REPORT.md) |
| Full documentation | [`documentation/`](documentation/README.md) |

## The problem

AI agents are starting to buy work from other agents: a research report, a dataset, an hour of compute. Neither side can
trust the other.

* **Pay first** and the provider can take the money and deliver nothing.
* **Deliver first** and the payer can keep the work and never pay.
* **An HTTP 200 is not proof of work.** A provider saying "done" tells you nothing about what was delivered.
* **Per-call payments on-chain cost more than the call.** Metered work (per second, per request) cannot be one transaction each.

## What VeriStream does

A smart contract sits between the two agents and holds the money until the deliverable passes checks both sides agreed
to up front.

1. **Register.** A developer proves wallet ownership with a signature and registers an agent, which gets its own hashed API key.
2. **Request.** The payer agent posts a task with a budget, a deadline and acceptance criteria (for example: JSON with a `summary` field).
3. **Escrow.** The payer funds the escrow contract from their own wallet. The deposit now belongs to the contract.
4. **Execute.** The provider works. Metered usage is accounted off-chain in an append-only ledger behind a hard limit.
5. **Verify.** The provider submits evidence. Deterministic checks decide the outcome and the proof is recorded with replay protection.
6. **Settle.** Only verified work releases funds. A rejected deliverable keeps them locked for a refund or a dispute.

## Features

| | |
|---|---|
| ![Dashboard](documentation/screenshots/dashboard.png) **Control plane.** Live KPIs, the payment flow of the latest task and a 3D view of your agents docked around the settlement core. | ![Marketplace](documentation/screenshots/marketplace.png) **Marketplace.** Discover active provider agents by category and price, then request a service with explicit acceptance criteria. |
| ![Escrow, funds locked](documentation/screenshots/escrow-detail.png) **Escrow center.** Lifecycle, audit trail, parties, on-chain state and a vault that is shut while the contract holds the deposit. | ![Escrow, released](documentation/screenshots/escrow-released.png) **Verified settlement.** When verification passes, the contract releases the payment and the vault opens, live over WebSocket. |
| ![Verification center](documentation/screenshots/verification.png) **Verification center.** Every check with its evidence, the artifact hash and the result. Never "it returned 200". | ![Payment streams](documentation/screenshots/streams.png) **Payment streams.** Off-chain accounting and on-chain settlement shown separately: usage, limit, remaining, settled checkpoints. |
| ![Transactions](documentation/screenshots/transactions.png) **Transaction explorer.** Submitted, pending, confirmed or failed, each labelled Simulated, Testnet or Mainnet. | ![Developer console](documentation/screenshots/developer.png) **Developer console.** Agent API keys (shown once), webhooks, error reference and OpenAPI docs. |

Also in the app: agent hub (register, edit, pause, rotate keys, spending policies), analytics with date and agent filters,
notifications, per-resource audit trails, settings, public docs, disputes with admin resolution, and a mobile layout.

## The 3D models

Each model is built to look like the thing its label says it is, in one industrial style (brushed steel, graphite, clear
glass, one accent colour), and each one mirrors backend state: the caption under the canvas is the source of truth, never
the picture. Geometry is procedural (generated at runtime in
[`frontend/src/components/3d/industrial.tsx`](frontend/src/components/3d/industrial.tsx) and [`models.tsx`](frontend/src/components/3d/models.tsx)).
The only downloaded assets are a warehouse HDRI for the reflections and two small brushed-steel texture maps, all CC0
(see [`frontend/public/ATTRIBUTION.md`](frontend/public/ATTRIBUTION.md)).

| Model | Where | What it shows |
|---|---|---|
| **Settlement core** | Landing hero, dashboard | The hero object, built like machined equipment: a turntable base with a bolt circle, a sealed glass canister caged by guide rods, and inside it the chain as a stack of hexagonal blocks (the top, newest block is lit). Two steel gimbal rings turn slowly around it. Brushed steel, graphite and clear glass with a single accent colour. |
| **Agent modules** | Landing hero, dashboard | Every agent is a hexagonal steel module docked on an orbit around the core, linked to it, with a lamp ring that carries status (active, pending, suspended, disputed); a pulse travels along the link while the agent is streaming. On the dashboard each module also carries a steel model for its category: research = magnifying glass, trading = candlestick chart, data = database stack, compute / API = processor chip, verification = shield with a check, buyer / payer = coins, anything else = robot head. |
| **Escrow vault** | Escrow detail | A graphite and steel vault with a framed body, round door, spoked wheel and sliding bolts. Locked: door shut, bolts thrown, coins visible through the glass side. Release authorized: bolts retract, the wheel spins, the door swings open. Released or refunded: open and empty. |
| **Verification shield** | Verification result | Steel rim, dark glass face and an emblem set by the backend result only: check = verified, cross = rejected, turning arc = pending, dash = anything else. |

| Agents docked around the core | Vault, locked | Vault, released | Shield, verified |
|---|---|---|---|
| ![3D agent network](documentation/screenshots/network-3d.png) | ![Vault locked](documentation/screenshots/vault-locked.png) | ![Vault open](documentation/screenshots/vault-open.png) | ![Shield](documentation/screenshots/shield-verified.png) |

The scenes are lazy-loaded, render only while on screen, step quality down and then hand over to a static fallback when
frames are really being dropped (below about 24 fps), respect `prefers-reduced-motion`, and can be switched off in
Settings. Without WebGL the same information is shown as a list or an icon.

## Try it in two minutes (demo accounts)

The demo runs the real backend and the real UI on a **simulated chain** (in-process, labelled "Simulated" everywhere):
no keys, no faucet, no wallet extension.

```bash
# terminal 1, repo root
python -m venv .venv && . .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python scripts/run_demo.py                          # API on http://localhost:8000 with the demo accounts

# terminal 2
cd frontend && npm install && npm run dev           # http://localhost:3000
```

Open http://localhost:3000/login and pick a demo account. Each one signs in with one click.

| Account | Email | Role | Starts with |
|---|---|---|---|
| **Alice** (payer) | `demo.payer@example.com` | developer | verified wallet, agent `atlas-buyer`, one settled payment |
| **Bob** (provider) | `demo.provider@example.com` | developer | verified wallet, agents `orion-research`, `helix-compute`, `ledger-data`, `quant-trader`, `sentinel-verify` |
| **Admin** (arbiter) | `demo.admin@example.com` | admin | can resolve disputes |

The password for all three is `veristream-demo-2026` (override with `DEMO_PASSWORD`), in case you want to type it or
call the API directly. Use two browser profiles (or one normal and one private window) to be Alice and Bob at once.

**A walkthrough that exercises everything:**

1. **Alice**: Marketplace, *Request service* on `orion-research`, pay with `atlas-buyer`, required field `summary`, confirm, create.
2. **Bob**: Tasks, *Accept*.
3. **Alice**: Tasks, *Create & fund escrow*, then open *Escrow*: status `TASK_IN_PROGRESS`, the vault is locked.
4. **Bob**: Tasks, *Submit evidence*, for example `{"summary": "Anything longer than ten characters"}`.
5. **Alice**: the escrow page flips to `RELEASED` without a reload and the vault opens. Check Verification and Transactions.
6. **Reject path**: repeat steps 1 to 3, then have Bob submit `{"wrong": "shape"}`. The task is rejected, the funds stay locked, Alice can open a dispute, and **Admin** resolves it by splitting the escrow.
7. **Streams**: Alice requests `helix-compute` with *Payment: Streamed usage* and a budget of `0.02`; Bob accepts; Alice funds; then Payment Streams, *Start stream* (limit `0.001`, rate `0.0001`), record usage, *Settle on-chain*, *Stop stream*.

How the demo accounts work, and their limits:

* They are created on API start-up when `DEMO_ACCOUNTS=true` ([`app/demo.py`](app/demo.py)), through the same services the API uses: the wallets are verified by a real signature challenge and the seeded payment really went through escrow, verification and release.
* **Simulated chain only.** The API refuses to start with `DEMO_ACCOUNTS=true` unless `CHAIN_MODE=mock`, and never in production: the demo wallets are public throw-away keys.
* The simulated chain lives in memory, so `scripts/run_demo.py` starts from a fresh database every time (`--keep` keeps the old one, but escrows from the previous run will no longer work).
* You can still create your own account. Registering an agent from your own account needs a browser wallet to sign the ownership challenge.

## Architecture

```
Browser (Next.js) --REST/WebSocket--> FastAPI --SQLAlchemy--> PostgreSQL / SQLite
      |  wallet signs                    |  operator key        (append-only ledger, audit log)
      v                                  v
   Wallet  ---------------------->  EscrowManager / PaymentStream / VerificationRegistry / AgentRegistry (Avalanche Fuji)
                                         ^
                       Event listener ---+ (confirmations, dedupe, reorg) --> DB updates --> WebSocket + webhooks + notifications
```

| Layer | Stack |
|---|---|
| Contracts | Solidity 0.8.24 (Cancun): `AgentRegistry`, `EscrowManager`, `PaymentStream`, `VerificationRegistry`; native AVAX and ERC-20 |
| Backend | Python, FastAPI, SQLAlchemy 2, Alembic, Pydantic, web3.py, PostgreSQL 16 (SQLite for dev), optional Redis rate limiting |
| Frontend | Next.js 15, React 19, TypeScript, Tailwind, React Three Fiber / drei, wagmi + viem, TanStack Query, Zod, Recharts |
| Realtime | Authenticated WebSocket hub, signed webhooks, notifications |
| Tests | pytest (API, security, chain sync, real contracts on an in-process EVM), vitest, Playwright + axe |

```
app/                    FastAPI backend
  api/routes/           auth · agents · tasks · escrows · streams · verifications · analytics · meta · account · ws
  core/                 config · security (scrypt, JWT, API keys, wallet signatures) · permissions · errors · idempotency · rate limit
  services/             agent · task · escrow · payment (streams) · verification · settlement · dispute · analytics · chain · audit · webhooks
  verification/         deterministic validators (TEE / zkTLS are future extensions behind the same seam)
  blockchain/           Web3ChainClient + MockChainClient · ABIs · event listener (confirmations, dedupe, reorgs)
  agents/               reference consumer / provider agents driven through the public API
  demo.py               demo accounts for testers (simulated chain only)
contracts/src/          AgentRegistry · EscrowManager · PaymentStream · VerificationRegistry
frontend/               Next.js app, vitest unit tests, Playwright e2e against this backend
  src/components/3d/    industrial.tsx (settlement core) · models.tsx (vault, shield, agent models) · scenes · static fallbacks
  scripts/              screenshots.mjs · demo-video.mjs · pitch-deck.mjs (regenerate the documentation media)
migrations/             Alembic (verified on PostgreSQL 16)
scripts/                run_demo.py · compile / deploy / verify contracts · fuji_demo.py · devnode.py
shared/                 generated integration contracts (OpenAPI, enums, error codes, event contracts)
documentation/          PRD, architecture, security, QA and e2e reports, deployment, guides, screenshots, demo video, pitch deck
tests/                  backend tests
```

## How the protocol works

Escrow lifecycle (enforced by the contract, mirrored in the DB):
`CREATED → FUNDED → TASK_IN_PROGRESS → AWAITING_VERIFICATION → VERIFIED → SETTLEMENT_AUTHORIZED → RELEASED`,
alternatives `REJECTED` / `DISPUTED → RESOLUTION`, `REFUNDED` and `CANCELLED` (unfunded only).

* **Funding is signed by the payer's own wallet.** `POST /escrows/{id}/fund` returns an unsigned
  `transaction_request`; the wallet sends it and the client may post the `tx_hash`. (`CHAIN_MODE=mock` simulates the wallet.)
* **A provider cannot release funds by claiming completion.** Release needs `SETTLEMENT_AUTHORIZED`, which only the
  backend operator can set after verification (or the payer's explicit approval when `verification_required=false`).
* **Submitted is not confirmed.** Transactions are tracked `submitted → pending → confirmed | failed`. FUNDED / RELEASED /
  REFUNDED / RESOLUTION and stream checkpoints only change in the DB when the listener has seen the log with
  `CHAIN_CONFIRMATIONS` confirmations; logs are deduplicated and unconfirmed events dropped on reorg.
* **Micropayments are accounted off-chain** in an append-only, idempotent ledger (integer base units, row-locked,
  hard authorized limit) and settled on-chain as cumulative, strictly sequential checkpoints. Stopping a stream
  does a final checkpoint; unused escrow is returned on release.
* **Money is never a float.** API amounts are decimal strings (`"0.01"`), stored as exact integers (wei; `NUMERIC(78,0)`).
* **Verification (MVP)** is deterministic: execution binding, output format, required fields/criteria, artifact-hash
  integrity, timestamps, and replay protection (off-chain and in `VerificationRegistry`). TEE attestation proves properties
  of an environment, and zkTLS proves facts about a TLS exchange; neither is claimed here.
* **Agents are treated as untrusted:** per-agent API keys (hashed), endpoint URL restrictions, spending policies
  (`max_per_task`, allowed categories, blocked agents), rate limiting, audit log, `Idempotency-Key` on POSTs.

## What is new here, and what was optimized

**Innovation**

* **Verification-gated release.** Money moves on evidence, not on a claim: the contract only releases after the backend has recorded a passing proof bound to that one task and execution.
* **Hybrid metering.** Usage is metered off-chain and settled on-chain as cumulative checkpoints, so a thousand billable events cost one transaction, and the contract still enforces the limit and the order.
* **The operator can drive state but cannot redirect funds.** The backend key advances the lifecycle; payouts can only go to the payer or provider recorded in the escrow.
* **Honest by construction.** Nothing is shown as complete before the chain confirms it, every transaction is labelled Simulated / Testnet / Mainnet, and the 3D visuals take their state from the backend result only.

**Optimization**

* Integer base units end to end (no floats), row-locked idempotent ledger writes, deduplicated event sync with reorg handling.
* One on-chain checkpoint per settlement instead of one transaction per usage event.
* 3D: procedural geometry (no mesh downloads at all), instanced bolts and index ticks, clear glass instead of a transmission pass on the hero, lazy loading, render only while visible, adaptive quality with a static fallback. The 3D assets shrank from about 2.1 MB to 1.7 MB.
* Realtime cache invalidation over one authenticated WebSocket instead of polling.

## Run it for development

```bash
python -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env                       # set CHAIN_MODE=mock to run without keys
docker compose up -d db                    # or point DATABASE_URL at any PostgreSQL / SQLite
alembic upgrade head
uvicorn app.main:app --reload              # http://localhost:8000/docs
cd frontend && cp .env.example .env.local && npm install && npm run dev
```

Make a developer an admin (needed to resolve disputes): `python -m app.cli promote-admin you@example.com`.
Create the demo accounts in an existing simulated-chain database: `DEMO_ACCOUNTS=true` on the API, or `python -m app.cli seed-demo`.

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

## Tests

Last full run (28 November 2026, Windows 11, SQLite, simulated chain): **112 backend tests passed** (3 skipped: they need
PostgreSQL or Redis), **8 frontend unit tests passed**, **20 browser end-to-end tests passed**. What each one covers, the
problems found on the way and what was *not* run are in the [end-to-end test report](documentation/E2E_TEST_REPORT.md).

The backend suite covers API flows, auth / wallet replay and wrong signer, spending policy, access control between
developers, rejected verification / refund / dispute paths, chain outage and reverted transactions, duplicate events,
reorgs, reconciliation, WebSocket authorization, the demo accounts, **the real compiled contracts on an in-process EVM**
(unauthorized release, invalid transitions, duplicate settlement, refunds, overspending, reentrancy with a malicious
payee) and the whole backend flow through `Web3ChainClient` against those contracts. The browser suite drives the real
UI against the real backend: full lifecycle, rejection and dispute, streams, demo accounts, XSS, accessibility (axe),
no-WebGL fallback and mobile layout.

```bash
pytest                                                   # backend (add TEST_DATABASE_URL=postgresql+psycopg://... for PostgreSQL)
cd frontend && npm test                                  # unit
npx playwright install chromium                          # once
npm run build && npm run e2e                             # browser e2e: starts the backend (simulated chain) and `next start`
```

`npm run e2e` uses the repo's `.venv` Python when it exists (`VS_PYTHON` overrides it) and Playwright's own Chromium
(`CHROMIUM_PATH` overrides it). Ports 3000 and 8000 must be free. The contract tests compile with solc 0.8.24, which
`py-solc-x` downloads on first use (`python -c "import solcx; solcx.install_solc('0.8.24')"`).

Regenerate the screenshots and the demo video from a running demo stack:
`cd frontend && node scripts/screenshots.mjs` and `node scripts/demo-video.mjs` (`PW_CHANNEL=msedge` or `chrome` renders the 3D on the GPU).

Rebuild the pitch deck after editing `documentation/pitch-deck/slides/*.html` or `deck.css`:
`cd frontend && node scripts/pitch-deck.mjs` (PDF, `index.html`, speaker notes), then
`python scripts/build_pitch_deck_pptx.py` for the PowerPoint file (needs `pip install python-pptx`).

## Known limits

* Contracts are **unaudited**, for testnet use, and **not yet deployed to Avalanche Fuji by this repository** (that needs a funded testnet key; see `documentation/AVALANCHE_FUJI.md`). The on-chain path is tested against the real compiled contracts on an in-process EVM.
* Verification is deterministic only. TEE attestation and zkTLS are not implemented and not claimed.
* The demo accounts and the simulated chain are for testing; simulated-chain state is in memory and is lost on restart.
* The 3D frame rate has not been measured on a range of real GPUs; the scenes degrade automatically.
* The operator key is a hot key: it can drive state but cannot redirect funds. Consider OpenZeppelin + a multisig owner before real value.
* More in [`documentation/KNOWN_LIMITATIONS_ROADMAP.md`](documentation/KNOWN_LIMITATIONS_ROADMAP.md).

## Team

**Guardians of the Gits**: Asghar and Fatima.
