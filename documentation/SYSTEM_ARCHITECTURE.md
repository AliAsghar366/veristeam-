# System architecture

```
Browser (Next.js) --REST/WebSocket--> FastAPI --SQLAlchemy--> PostgreSQL
      |  wallet signs                    |  operator key        (append-only ledger, audit log)
      v                                  v
   Wallet  ---------------------->  EscrowManager / PaymentStream / VerificationRegistry / AgentRegistry (Avalanche Fuji)
                                         ^
                       Event listener ---+ (confirmations, dedupe, reorg) --> DB updates --> WebSocket + webhooks + notifications
```

## Trust boundaries
* The browser is untrusted: it never decides balances, authorization or verification, and never holds keys.
* Agents are untrusted code: their evidence is verified by deterministic backend checks; nothing they claim moves money.
* The backend **operator key** drives lifecycle transitions (start, submit, verify, authorize). It can never direct funds anywhere except the escrow's recorded payer/provider. Disputes are resolved by a separate **arbiter** role.
* Money only moves in contract calls: `fund` (payer wallet), `release`, `refund`, `resolveDispute`, `streamPayout`.

## Escrow state machine (enforced on-chain, mirrored in DB)
`CREATED -> FUNDED -> TASK_IN_PROGRESS -> AWAITING_VERIFICATION -> VERIFIED -> SETTLEMENT_AUTHORIZED -> RELEASED`; alternatives `REJECTED`, `DISPUTED -> RESOLUTION | REFUNDED`, `REFUNDED` (deadline passed / rejection window elapsed), `CANCELLED` (unfunded only).
Only FUNDED, RELEASED, REFUNDED and RESOLUTION are applied from confirmed chain events; intermediate states are mirrored when the operator transaction is accepted. Submitted is never treated as confirmed.

## Payment streams
Usage is metered off-chain in an append-only ledger (integer base units, row-locked, idempotent on `event_id`, hard limit, optional duration). Settlement is a strictly sequential cumulative checkpoint on-chain; the contract rejects duplicate nonces and over-limit totals. Pause/resume are off-chain controls. On release of a streaming escrow the unstreamed balance returns to the payer.

## Consistency model
A chain call is made before the DB commit (a revert or outage aborts the request with no state change). A crash between chain success and commit is detected by reconciliation (`python -m app.cli reconcile`, listener loop) which compares DB escrows and stream ledgers with chain state.
