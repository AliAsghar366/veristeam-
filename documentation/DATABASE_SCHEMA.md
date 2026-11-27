# Database schema

Authoritative column listing: [`shared/data-models.md`](../shared/data-models.md) (generated). Tables: users, wallets, wallet_challenges, agents, tasks, escrows, payment_streams, payment_ledger, verifications, transactions, disputes, audit_logs, chain_events, sync_state, idempotency_keys, notifications, webhooks, webhook_deliveries.

Rules: foreign keys everywhere; unique idempotency keys (`payment_ledger(stream_id, idempotency_key)`, `idempotency_keys(scope, key)`, tasks `(created_by, request_id)`); unique `(transaction_hash, log_index)` for chain events; indexes on wallet addresses and transaction hashes; UTC timestamps; money as `NUMERIC(78,0)` integers.
`payment_ledger` and `audit_logs` are **append-only** (ORM listeners reject UPDATE/DELETE); corrections are `adjustment` entries.
Migrations: `migrations/versions/0001`, `0002` (verified upgrade, `alembic check`, downgrade and re-upgrade on PostgreSQL 16).
