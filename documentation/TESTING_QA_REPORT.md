# Testing and QA report

All numbers below come from runs executed in this repository's build environment (final runs after the last code change). Anything not run is listed under "Not executed".

## Executed results
| Suite | Command | Result |
|---|---|---|
| Backend (API, services, chain sync, security, contracts on EVM, web3 client, Avalanche/ERC-20) | `pytest` on **PostgreSQL 16** | **110 passed**, 0 failed |
| Same on SQLite | `pytest` | 108 passed, 2 skipped (the PostgreSQL-only concurrency tests) |
| - of which: real contracts on py-evm (Cancun) | `pytest tests/contracts` | 22 tests |
| - of which: security validation | `pytest tests/test_security.py` | 9 tests (incl. Redis-shared rate limit with a real `redis-server`) |
| Frontend unit | `npm test` (vitest) | 8 passed |
| Frontend end-to-end | `npm run e2e` (Playwright, real backend + simulated chain + built Next.js) | **18 passed** |
| Real-blockchain end-to-end | `npm run e2e:real` (local Hardhat node, chain id 43113, Cancun; real contracts, signing wallet, backend in web3 mode) | **7 passed** (see AVALANCHE_FUJI.md; not Fuji itself) |
| Accessibility | axe-core WCAG 2.0/2.1 A+AA inside e2e, 14 pages with real data | 0 serious/critical violations |
| Type checking / build | `tsc --noEmit`, `next build` | clean |
| Migrations (0001-0003) | `alembic upgrade head`, `check`, `downgrade base`, `upgrade head` on PostgreSQL 16 | pass, no drift |
| Lighthouse (mobile emulation, headless, software GL) | `/`, `/docs`, `/login` | Performance 86 / 93 / 88, Accessibility 98, Best practices 100, SEO 100; LCP 0.8 s / 0.8 s / 3.5 s; CLS 0 |

## Required end-to-end demonstration (spec 9.4)
`frontend/e2e/flow.spec.ts` "full agent-to-agent payment lifecycle": User A and B register, connect wallets (signature-verified) and register Agent A and B; A requests a task with a budget; B accepts; A funds escrow; B submits a deliverable; verification evaluates it and stores evidence; settlement is authorized and the contract releases; A's page updates live over WebSocket; both users see transactions, verification and the audit trail. Run on the **simulated chain** through the real backend and API; the identical flow runs through `Web3ChainClient` against the real compiled contracts on py-evm in `tests/test_web3_integration.py` (the payer's wallet signs the deposit).

## Failure and edge coverage
Incomplete task, rejected verification (+ refund window, dispute, admin resolution), deadline refund, failed wallet authorization, wrong-signer / replayed signature, reverted chain transaction (no partial state), chain outage (503, recovers), duplicate events and cursor rescans, reorg of unconfirmed events, unauthorized access between developers, spending-policy violations, replayed artifacts, idempotency keys, concurrent usage (PostgreSQL row locks), no wallet installed, API outage with retry, route protection, WebGL unavailable, mobile layout.

## Defects found by the tests (fixed)
1. Chain ids above 32 bits overflowed an INTEGER column (found by the EVM-backed integration test on PostgreSQL).
2. A NUL byte in a path/query value produced HTTP 500 on PostgreSQL (found by the injection test) - now 422.
3. Replay of a rejected artifact hash reverted the on-chain proof registry - now recorded without binding the artifact.
4. 3D scenes were too heavy under software rendering and could starve the main thread - added adaptive quality with static fallback.
5. Accessibility: `aria-label` on non-interactive elements (axe `aria-prohibited-attr`) - fixed.

## Not executed / limits (do not read these as passing)
* **Foundry tests** (`contracts/test/EscrowManager.t.sol`): compile against forge-std v1.9.4 but were never run (no Foundry binary). The py-evm suite is the executed equivalent.
* **Avalanche Fuji**: nothing has been deployed or indexed on Fuji yet (needs a Fuji key funded from the faucet); only read-only checks (chain id, USDC token, gas estimate) ran against the real network. See AVALANCHE_FUJI.md.
* **MetaMask or any real wallet UI**: only an injected EIP-1193 test wallet that signs with a real key.
* **60 FPS** on real GPUs and visual regression: not measured; CI renders WebGL in software.
* One Playwright oddity was observed and worked around, not root-caused: a test that pressed Tab on the dashboard and then called `locator.focus()` on the next page hung until timeout; the same checks pass when performed on `/agents` directly. All other navigations across dashboard pages are exercised by the suite.
* Manual screen-reader testing, cross-browser (only Chromium), load testing, and an independent security audit.
