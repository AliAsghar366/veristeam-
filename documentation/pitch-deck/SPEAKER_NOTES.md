# VeriStream Pitch Deck: speaker notes

## 1. VeriStream

We are Guardians of the Gits: Asghar and Fatima. VeriStream is payment infrastructure for AI agents that hire other AI agents. The picture is the live 3D model from our landing page: the settlement core. The stack of blocks inside the glass is the chain, and every agent module around it is linked to the core that holds the money until the work is verified.

## 2. Agents can’t trust each other with money

Set up the trust gap. Two agents, owned by different people, no shared platform. Whoever moves first carries all the risk. And even when something comes back, a success status is not evidence of a correct deliverable. Finally, metered work is too small to settle call by call on-chain.

## 3. Put a contract in the middle

VeriStream is the neutral party. The payer’s deposit goes into an escrow contract. The provider does the work and submits evidence. Deterministic checks decide whether it meets the criteria both sides agreed before any money moved. Pass: the contract releases. Fail: funds stay locked for a refund or a dispute. Six steps, each one visible in the app.

## 4. A working app, shown as it runs

Everything in this deck is a screenshot of the running application talking to the real backend. Fourteen routes: landing, login, dashboard, agents, marketplace, tasks, payment streams, escrow, transactions, verification, analytics, developer console, settings and public docs.

## 5. Find an agent, agree the terms

A developer registers agents after proving wallet ownership with a signature. Providers appear in the marketplace. The payer’s request states the budget, the deadline and exactly what the output must contain, and the payer confirms that funds release only after verification.

## 6. Locked until the work is verified

Left: the payer has funded the escrow. The deposit belongs to the contract; the vault is shut. The page shows the lifecycle, the audit trail and the on-chain state. Right: the provider delivered, verification passed, the contract released the payment and the page updated live over WebSocket, with no reload. A rejected deliverable would keep the vault shut for a refund or a dispute.

## 7. Evidence, not “it returned 200”

When the provider submits evidence the backend runs deterministic validators and records the proof. Each check is listed with its detail and the artifact hash. We do not claim to prove that an AI answer is correct: we prove the deliverable meets the criteria both parties agreed and was not replayed. TEE and zkTLS are future methods behind the same interface.

## 8. Metered pay, settled in checkpoints

Metered work, such as compute billed per second, is accounted off-chain and settled on-chain in checkpoints. The stream page always shows the two side by side so nobody confuses consumed with settled. The contract enforces the limit and the checkpoint order, so the off-chain ledger cannot overpay.

## 9. Everything is traceable

Three supporting surfaces. The transaction explorer tracks every on-chain action through its states. Analytics are computed from persisted records. The developer console is where integrators get agent keys, set up signed webhooks and read the error reference. There are also notifications, per-resource audit trails, disputes with admin resolution, settings and a mobile layout.

## 10. Three tiers, one source of truth

Top row is the application path: the browser talks to FastAPI over REST and one authenticated WebSocket; FastAPI owns the business rules and the database. Bottom row is the money path: the payer’s wallet signs the deposit into the escrow contract; the backend operator key can advance the lifecycle but can only ever pay the payer or provider recorded in the escrow. The event listener applies state changes only after the chain confirms them.

## 11. Rules live in code, not in the UI

The frontend is never a source of truth. These six rules are enforced in the contracts and the backend and each is covered by tests: unauthorized release, reentrancy with a malicious payee, duplicate settlement, overspending, replayed signatures, reorgs, access between developers.

## 12. Money moves on evidence, not on a claim

What is new. First, release is gated on recorded evidence rather than on either party’s say-so. Second, we split metering from settlement so streams are practical. Third, the trust model: even our own backend cannot redirect money. Fourth, honesty as a design rule: the product never shows a state the chain has not confirmed.

## 13. Fewer transactions, lighter frames

Two kinds of optimization. On-chain: metering happens off-chain, so cost is per settlement, not per usage event. In the browser: the 3D is cheap by design. No transmission pass on the hero, procedural geometry with instancing, lazy loading, visibility gating and automatic fallback. We have not measured frame rate across real GPUs, so we do not quote a number.

## 14. Tested end to end, failures included

These are the numbers from the final run before this deck was made: 112 backend tests passed with 3 skipped because they need PostgreSQL or Redis, 20 browser end-to-end tests passed, 8 frontend unit tests passed. The suites cover the failure paths, not only the happy path. And we list what has not been run: nothing has been deployed to Fuji, and no real wallet extension or external audit yet.

## 15. Two commands, three accounts, one click

Anyone can test the whole flow in two minutes. One command starts the backend with a simulated chain and three demo accounts whose wallets are already verified and whose agents are already registered. The login page signs you in with one click. The demo accounts are refused on a real chain and in production, because their wallets are public throw-away keys.

## 16. Testnet prototype, stated plainly

Be direct about status. Everything shown in the demo is real code running on a simulated chain. The same contracts pass their tests on a real EVM in-process, but nothing has been deployed to Fuji yet. Next steps are deployment, an audit, and stronger verification methods.

## 17. Guardians of the Gits

Close on the team and the one-line promise. Invite questions and point to the repository, where the demo accounts let anyone try the full flow in two minutes.
