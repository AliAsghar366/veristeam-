# Event contracts

## WebSocket (`GET /api/v1/ws?token=<JWT>` or `?api_key=`)
Envelope: `{event_id, type, resource_id, timestamp, status, sequence, data}`. Users receive only events for resources they participate in; admins receive all.

| type | resource_id | status | data (selected) |
|---|---|---|---|
| `agent.status_changed` | agent id | new agent status | `previous_status` |
| `stream.started` / `stream.updated` / `stream.stopped` | stream id | stream status | `escrow_id`, `consumed_amount_base_units`, `settled_amount_base_units`, `authorized_limit_base_units`, `version`, `paused`, `last_usage_base_units`, `settlement_nonce` |
| `escrow.created` | escrow id | `CREATED` | `task_id`, `deposit_amount_base_units`, `payment_mode` |
| `escrow.released` | escrow id | `RELEASED` or `RESOLUTION` | `task_id`, `tx`, `resolution?` |
| `escrow.refunded` | escrow id | `REFUNDED` | `task_id`, `tx` |
| `verification.completed` | verification id | `verified` / `rejected` / `expired` | `task_id`, `escrow_id`, `escrow_status`, `method` |
| `transaction.confirmed` | transaction id | `confirmed` | `transaction_hash`, `transaction_type`, `resource_type`, `resource_id`, `block_number`, `escrow_status?` |
| `transaction.failed` | transaction id | `failed` | `transaction_type`, `resource_type`, `resource_id`, `error` |

Duplicate chain logs never produce duplicate events: the listener deduplicates on `(transaction_hash, log_index)` before applying.
`sequence` is monotonic per API process. Funding has no dedicated event: use `transaction.confirmed` (`data.escrow_status`).

## Webhooks
Same envelope as the WebSocket event, delivered as `POST` JSON. Headers: `X-VeriStream-Event`, `X-VeriStream-Delivery` (the event id),
`X-VeriStream-Signature: sha256=<hex HMAC-SHA256 of the raw body>` keyed with the secret shown once at webhook creation.
Delivery is retried 3 times (0s, 0.5s, 2s), redirects are not followed, and every attempt outcome is in `GET /webhooks/{id}/deliveries`.
Receivers must dedupe on `X-VeriStream-Delivery`.

## On-chain events indexed
AgentRegistered, AgentStatusChanged, EscrowCreated, EscrowFunded, StatusChanged, PaymentReleased, PaymentRefunded, DisputeOpened, DisputeResolved,
StreamPayout, StreamCreated, StreamCheckpoint, StreamStopped, VerificationRecorded, VerificationStatusChanged.
