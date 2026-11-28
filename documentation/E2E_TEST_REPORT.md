# End-to-end test report

**Run date:** 28 November 2026 · **Environment:** Windows 11, Python 3.13, Node 22, SQLite, simulated chain (`CHAIN_MODE=mock`),
production Next.js build, Playwright Chromium (headless, software WebGL).

This report covers the run made after the 3D model rework and the demo accounts were added. Everything listed under
"Results" was executed; anything not executed is listed at the end.

## Results

| Suite | Command | Result |
|---|---|---|
| Backend (API, services, security, chain sync, real contracts on an in-process EVM, web3 client, Avalanche / ERC-20, demo accounts) | `pytest` | **112 passed**, 3 skipped, 0 failed (3 min 51 s) |
| Frontend unit | `npm test` | **8 passed** |
| Browser end-to-end (real backend + simulated chain + `next start`) | `npm run e2e` | **20 passed**, 0 failed (6.5 min) |
| Type check | `tsc --noEmit` | clean |
| Production build | `next build` | clean, 17 routes |
| Scripted walkthrough (the demo video) | `node scripts/demo-video.mjs` | completed: every step below succeeded on a fresh database |

The 3 skipped backend tests need services that were not running on this machine: two PostgreSQL row-lock concurrency
tests and one Redis-shared rate-limit test.

### Re-run after the industrial 3D rework (same day)

The landing hero was rebuilt as the machined "settlement core", the vault and shield were restyled to match, the robot
mascot and the studio HDRI were removed, and the 3D quality monitor's give-up point was lowered from 40 fps to 24 fps.
After that change: `tsc --noEmit` clean, `next build` clean, `npm test` **8 passed**, `npm run e2e` **20 passed** (2.3 min;
the scenes are lighter, so the suite ran faster than the 6.5 min above). The backend was not touched and was not re-run.

One finding from this pass: the default threshold of drei's `PerformanceMonitor` (40 fps on a 60 Hz display) switched the
3D scenes to their static fallback on a machine that was simply capped at about 30 fps while rendering smoothly. The
threshold is now 24 fps, so quality only steps down when frames are really being dropped.

## Core functionality, step by step

Each row is a user-visible behaviour, how it was exercised, and what was asserted.

| # | Core function | Exercised by | Asserted |
|---|---|---|---|
| 1 | Sign-up, sign-in, bad credentials, route protection | `resilience.spec.ts` | Wrong password shows "invalid email or password"; protected routes redirect to `/login` |
| 2 | Demo accounts: one-click sign-in for payer, provider, admin | `demo.spec.ts`, `tests/test_demo_accounts.py` | Panel lists three accounts; each signs in; provider has its five agents; admin role is `admin` |
| 3 | Wallet connect and signature verification | `flow.spec.ts`, `resilience.spec.ts`, `tests/test_auth_wallet.py` | Wallet is verified by a signed challenge; connecting a wallet does not create a session; replay and wrong signer are refused |
| 4 | Agent registration, API key shown once, edit, filter | `flow.spec.ts`, `master.spec.ts` | Key starts `vsk_` and is shown once; agent appears in the hub and the marketplace |
| 5 | Marketplace discovery and service request with acceptance criteria | `flow.spec.ts`, `demo.spec.ts` | Request is blocked until the terms are confirmed; task appears as `requested` |
| 6 | Provider accepts the task | `flow.spec.ts`, `demo.spec.ts` | Task becomes `accepted` |
| 7 | Payer creates and funds the escrow | `flow.spec.ts`, `demo.spec.ts` | Task `in_progress`, escrow `TASK_IN_PROGRESS`, deposit shown, vault caption "funds locked" |
| 8 | Provider submits evidence; verification; settlement | `flow.spec.ts`, `demo.spec.ts` | Task `settled`; escrow flips to `RELEASED` on the payer's page **without a reload** (WebSocket); release transaction `confirmed` |
| 9 | Verification center | `flow.spec.ts` | Result `verified`; checks listed, including `artifact_not_replayed` |
| 10 | Rejected deliverable, refund window, dispute | `flow.spec.ts` (second test) | Task `rejected`, escrow `REJECTED`, refund blocked while the dispute window is open, dispute moves escrow to `DISPUTED` |
| 11 | Payment streams: start, meter, limit, settle, stop | `streams.spec.ts` | Consumed 0.0006 / remaining 0.0004; over-limit usage refused and totals unchanged; on-chain settled 0.0006 after one checkpoint; stream `stopped` |
| 12 | Cancel unfunded escrow, pause / resume stream, ledger, notifications, audit trail | `master.spec.ts` | Vault caption "awaiting deposit" then "cancelled"; ledger rows; notifications and audit entries present |
| 13 | Transactions explorer, analytics, dashboard KPIs | `flow.spec.ts`, `master.spec.ts` | Release row `confirmed`; success rate `100%`; settlements KPI increments by exactly one per settled task |
| 14 | Developer console: webhooks | `master.spec.ts` | Delivery is signed, secret shown once, delivery log and error reference visible |
| 15 | Settings: change password, mute notifications, reduce 3D | `master.spec.ts` | Old password stops working; 3D switches to the static fallback |
| 16 | 3D scenes | `resilience.spec.ts`, `master.spec.ts`, `demo.spec.ts` | Canvas renders in 3D mode; static fallback when WebGL is unavailable; vault and shield captions follow backend state |
| 17 | Security in the browser | `master.spec.ts` | Hostile agent metadata renders as inert text (no script execution) |
| 18 | Accessibility and responsive layout | `a11y.spec.ts`, `resilience.spec.ts` | No serious or critical axe violations (WCAG 2 A/AA) on any page with real data; keyboard operable; no horizontal overflow on mobile |
| 19 | Contracts on a real EVM | `tests/contracts`, `tests/test_web3_integration.py` | Unauthorized release, invalid transitions, duplicate settlement, overspending and reentrancy with a malicious payee are all refused; the full backend flow runs through `Web3ChainClient` |

## Browser tests run (20)

```
a11y.spec.ts        WCAG 2 A/AA: no serious or critical axe violations on any page (with real data present)
a11y.spec.ts        keyboard: skip link, sidebar and dialogs are operable without a mouse
demo.spec.ts        login page offers the three demo accounts and each one signs in
demo.spec.ts        demo payer and provider complete a verified payment without a wallet extension
flow.spec.ts        full agent-to-agent payment lifecycle through the UI against the real backend
flow.spec.ts        rejected deliverable withholds payment and the refund/dispute states are honest
master.spec.ts      landing page has the specified CTAs, no fabricated statistics, and public documentation
master.spec.ts      XSS: hostile agent metadata renders as inert text and never executes
master.spec.ts      notifications, audit trail, cancel escrow, pause/resume and the ledger through the UI
master.spec.ts      developer console: webhook delivery is signed, secret shown once, delivery log and error reference
master.spec.ts      settings: change password, mute notifications, reduce 3D preference
master.spec.ts      agent hub: filter, edit, and dashboard shows wallet / pending verification / security events
master.spec.ts      analytics filters and transactions explorer fields
resilience.spec.ts  route protection, bad credentials and session handling
resilience.spec.ts  empty, loading and error states; API outage recovers on retry
resilience.spec.ts  no wallet installed: honest messaging, wallet-gated actions blocked
resilience.spec.ts  wallet connection does not create a trusted session
resilience.spec.ts  3D network has a static fallback when WebGL is unavailable, and renders 3D otherwise
resilience.spec.ts  responsive: mobile navigation and no horizontal overflow
streams.spec.ts     payment stream: off-chain accounting vs on-chain settlement, limits and stop
```

## Problems found during this run, and what was done

1. **Two browser tests failed on the first run** (`settings: change password…` and `route protection, bad credentials…`).
   Cause: the new demo buttons were labelled "Sign in as …", so the tests' lookup of the *Sign in* button matched four
   buttons. The buttons were renamed "Continue as …"; the suite then passed 20 of 20. This was a defect in the new
   change, not in existing behaviour.
2. **Replaying the same evidence is rejected, as designed.** The screenshot script first submitted identical evidence on a
   second run and the task was (correctly) rejected by replay protection. The scripts now submit unique evidence per run.
3. **Environment setup on Windows.** `pip install -r requirements-dev.txt` fails on Python 3.13 because
   `eth-tester[py-evm]` pulls `safe-pysha3`, which has no wheel and needs a C compiler. Workaround used: install
   `requirements.txt`, `pytest`, `httpx`, `py-solc-x`, then `eth-tester` and `py-evm` with `--no-deps` plus
   `cached-property eth-bloom lru-dict py-ecc trie ckzg semantic_version pycryptodome`. The contract tests also need
   solc 0.8.24 (`python -c "import solcx; solcx.install_solc('0.8.24')"`). With that, all contract tests pass.
4. **The Playwright config assumed Linux paths** (`python3`, `/tmp`, `/opt/pw-browsers/chromium`). It now picks the
   repo's `.venv`, the OS temp directory and Playwright's own Chromium, with `VS_PYTHON` / `CHROMIUM_PATH` as overrides.
5. On Windows the API logs `ConnectionResetError: [WinError 10054]` from asyncio when a browser closes a WebSocket.
   It is noise from the Windows event loop at socket shutdown; no request fails because of it.

## Not executed (do not read these as passing)

* **Avalanche Fuji itself.** Nothing was deployed or run against the real testnet (that needs a funded key).
  The real-chain browser suite (`npm run e2e:real`, local Hardhat node) was not run in this session either.
* **PostgreSQL and Redis variants** of the backend suite (the 3 skipped tests). This run used SQLite.
* **A real wallet extension** such as MetaMask. Browser tests use an injected EIP-1193 test wallet that signs with a real key;
  the demo accounts need no wallet because the simulated chain stands in for it.
* **Frame rate on real GPUs, cross-browser, load testing, manual screen-reader testing, independent security audit.**
* Foundry tests (`contracts/test/*.t.sol`): no Foundry binary here; the Python EVM suite is the executed equivalent.
