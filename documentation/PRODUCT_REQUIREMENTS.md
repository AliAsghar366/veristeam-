# Product requirements and traceability

**Mission (VS-MASTER-001 section 1):** a functional Web3 product that lets autonomous AI agents pay other agents and services through payment streams and smart-contract escrow, with verification, transaction tracking, audit history, wallet connectivity and developer APIs.

**Users:** developers who register and operate agents (payer and provider roles), administrators who resolve disputes, and integrators who automate agents through API keys and webhooks.

## Release acceptance criteria (section 14) and status

| Criterion | Status | Evidence / caveat |
|---|---|---|
| All major pages implemented and design consistent | Met | 14 routes + public docs; one glass design system; axe WCAG A/AA clean on all |
| Responsive behavior tested and 3D optimized | Partly | Mobile viewport + no-overflow e2e; 3D is lazy-loaded, visibility-gated, adaptive (falls back to cheaper material then static). **60 FPS was not measured on real GPUs** (CI uses software rendering). GLB/HDRI are not Draco/KTX compressed |
| Authentication and wallet integration work | Met (simulated wallet) | Signature challenge, nonce, replay and wrong-signer tests. Tested with an injected EIP-1193 test wallet, not MetaMask |
| Agent registration and management work | Met | Register, edit, activate/deactivate, key rotation, filters, audit trail |
| Payment stream functionality works | Met | Create, usage (idempotent), limits, pause, resume, stop, duration cap, checkpoint settlement, ledger |
| Escrow create/fund/release and permitted refund/dispute paths work | Met | Including cancel of unfunded escrows; dispute split resolution by admin |
| Verification workflow and settlement work | Met | Deterministic checks + replay protection; TEE/zkTLS are not implemented and not claimed |
| Blockchain transactions are correctly indexed | Met on in-process EVM only | Event sync (confirmations, dedupe, reorg) tested against real contracts on py-evm. **Not run against Avalanche Fuji yet** (needs a funded key; see AVALANCHE_FUJI.md) |
| Frontend and backend integrated; migrations work | Met | 18 browser tests against the real API; Alembic 0001-0002 upgrade/downgrade/check verified on PostgreSQL 16 |
| Automated tests pass; critical security issues resolved | Met | See TESTING_QA_REPORT. One real defect found by the suite (NUL bytes -> 500 on PostgreSQL) was fixed. No independent security review has taken place |
| No fabricated financial data displayed | Met | Every figure is from the API; empty states otherwise; e2e asserts no invented stats on the landing page |
| Deployment instructions complete | Met | DEPLOYMENT.md |
| Complete end-to-end demonstration succeeds | Met on simulated chain | `frontend/e2e/flow.spec.ts` (the section 9.4 scenario). Real-chain variant covered at API level (`tests/test_web3_integration.py`) |

## Traceability: page / module to implementation

| Spec | Implementation |
|---|---|
| 5.1 Landing | `frontend/src/app/page.tsx`, `/docs` |
| 5.2 Auth | `/login`, `core/security.py`, wallet challenge endpoints |
| 5.3 Dashboard | `dashboard/page.tsx` (wallet balance via wagmi on real chains), `/analytics/overview`, `/audit-logs` |
| 5.4 Agent Hub | `agents/*` pages, `agent_service` |
| 5.5 Payment Rails | `streams/page.tsx`, `payment_service`, `PaymentStream.sol` (native AVAX or ERC-20) |
| 5.6 Escrow Center | `escrow/*`, `escrow_service`, `EscrowManager.sol` |
| 5.7 Verification | `verification/page.tsx`, `verification/engine.py`, `VerificationRegistry.sol` |
| 5.8 Explorer | `transactions/page.tsx`, `/transactions` (sender, receiver, token, network badge) |
| 5.9 Analytics | `analytics/page.tsx` (date and agent filters, computed from persisted records) |
| 5.10 Developer Console | `developer/page.tsx`: keys (shown once), webhooks, error reference, test environment |
| 5.11 Settings | `settings/page.tsx`: profile, wallets, password, notifications, network, preferences |
| 6 Backend modules | `app/services/*`, `app/api/routes/*` |
| 7 Contracts | `contracts/src`, `tests/contracts`, `contracts/test/*.t.sol` |
| 8 Integration | `frontend/src/services`, `shared/` generated contracts |
