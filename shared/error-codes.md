# Error codes

Every error is `{"error": {"code", "message", "details"}}`. Codes below are generated from the source.

## Generic

| code | HTTP |
|---|---|
| `unauthorized` | 401 |
| `forbidden` | 403 |
| `not_found` | 404 |
| `conflict` | 409 |
| `unprocessable` | 422 |
| `chain_unavailable` | 503 |
| `validation_error` | 422 |
| `rate_limited` | 429 |
| `bad_request` | 400 |

## Domain codes

| code | raised in |
|---|---|
| `agent_name_taken` | app/services/agent_service.py |
| `agent_not_active` | app/services/task_service.py |
| `agent_not_found` | app/api/routes/account.py, app/services/agent_service.py |
| `agent_suspended` | app/services/agent_service.py |
| `already_refunded` | app/services/escrow_service.py |
| `artifact_hash_mismatch` | app/services/task_service.py |
| `chain_reverted` | app/services/chain_service.py |
| `challenge_expired` | app/services/auth_service.py |
| `challenge_not_found` | app/services/auth_service.py |
| `challenge_used` | app/services/auth_service.py |
| `deadline_not_passed` | app/services/escrow_service.py |
| `deadline_passed` | app/services/escrow_service.py, app/services/task_service.py |
| `dispute_window_open` | app/services/escrow_service.py |
| `duplicate_event` | app/services/payment_service.py |
| `email_taken` | app/services/auth_service.py |
| `escrow_exists` | app/services/escrow_service.py |
| `escrow_not_found` | app/services/escrow_service.py |
| `execution_mismatch` | app/services/task_service.py |
| `funding_pending` | app/services/escrow_service.py |
| `invalid_address` | app/core/security.py |
| `invalid_adjustment` | app/services/payment_service.py |
| `invalid_amount` | app/utils/money.py |
| `invalid_credentials` | app/api/routes/account.py, app/services/auth_service.py |
| `invalid_deadline` | app/services/task_service.py |
| `invalid_endpoint` | app/services/agent_service.py |
| `invalid_escrow_state` | app/services/dispute_service.py, app/services/escrow_service.py, app/services/payment_service.py, app/services/settlement_service.py, app/services/verification_service.py |
| `invalid_parties` | app/services/task_service.py |
| `invalid_pricing` | app/services/agent_service.py, app/services/payment_service.py |
| `invalid_quantity` | app/utils/money.py |
| `invalid_signature` | app/services/auth_service.py |
| `invalid_stream_state` | app/services/payment_service.py |
| `invalid_task_state` | app/services/escrow_service.py, app/services/task_service.py, app/services/verification_service.py |
| `invalid_usage` | app/services/payment_service.py |
| `limit_exceeded` | app/services/payment_service.py |
| `no_open_dispute` | app/services/dispute_service.py |
| `no_provider` | app/services/task_service.py |
| `not_stream_escrow` | app/services/payment_service.py |
| `nothing_to_settle` | app/services/payment_service.py |
| `over_budget` | app/services/escrow_service.py |
| `over_escrow` | app/services/dispute_service.py, app/services/payment_service.py |
| `request_id_conflict` | app/services/task_service.py |
| `settlement_pending` | app/services/payment_service.py |
| `spending_policy_violation` | app/services/policy.py |
| `stream_expired` | app/services/payment_service.py |
| `stream_not_found` | app/services/payment_service.py |
| `stream_paused` | app/services/payment_service.py |
| `stream_stopped` | app/services/payment_service.py |
| `task_not_found` | app/services/task_service.py |
| `unsupported_chain` | app/services/auth_service.py |
| `unsupported_currency` | app/utils/money.py |
| `unsupported_resource` | app/api/routes/account.py |
| `verification_conflict` | app/services/verification_service.py |
| `verification_not_found` | app/services/verification_service.py |
| `wallet_not_verified` | app/services/agent_service.py |
| `wallet_taken` | app/services/auth_service.py |
| `webhook_exists` | app/services/webhook_service.py |
| `webhook_limit` | app/services/webhook_service.py |
| `webhook_not_found` | app/services/webhook_service.py |
