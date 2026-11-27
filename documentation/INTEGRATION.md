# Integration contract with VS-FE-001

Changes to anything below must be agreed with the frontend owner and mirrored in both documents.

## Conventions
* Base path `/api/v1`. Auth: `Authorization: Bearer <JWT>` (developers) or `X-API-Key: vsk_…` (a single agent).
* Errors: `{"error": {"code": "snake_case", "message": "…", "details": …}}` with the usual HTTP status codes
  (401 unauthenticated, 403 forbidden, 404 not found / not visible, 409 state conflict, 422 validation, 429 rate limit, 503 chain unavailable).
* Lists: `{"items": [...], "total": n, "limit": n, "offset": n}` (`?limit=1..100&offset=`).
* Money: decimal **strings** (`"0.01"`) with `currency` (`AVAX` native, 18 decimals; `USDC` ERC-20, 6 decimals); `*_base_units` fields are exact integer strings. Floats are rejected.
* Timestamps: UTC ISO-8601 `YYYY-MM-DDTHH:MM:SSZ`. IDs are prefixed strings (`agent_…`, `task_…`, `esc_…`, `strm_…`, `ver_…`, `tx_…`).
* Send `Idempotency-Key` on POSTs you may retry; the stored response is replayed (`Idempotency-Replayed: true`).

## Status enums
| Resource | Values |
|---|---|
| agent | `pending` `active` `suspended` `inactive` |
| task | `requested` `accepted` `in_progress` `submitted` `verified` `settled` `rejected` `disputed` `refunded` `resolved` `expired` `cancelled` |
| escrow | `CREATED` `FUNDED` `TASK_IN_PROGRESS` `AWAITING_VERIFICATION` `VERIFIED` `SETTLEMENT_AUTHORIZED` `RELEASED` `REJECTED` `DISPUTED` `RESOLUTION` `REFUNDED` `CANCELLED` |
| stream | `active` `paused` `limit_reached` `stopped` |
| verification | `pending` `verified` `rejected` `expired` `disputed` |
| transaction | `submitted` `pending` `confirmed` `failed` |

## Endpoints (all in the blueprint, plus the additions marked ＋)
Auth `POST /auth/register|login|wallet/challenge|wallet/verify`, ＋`GET /auth/me`, ＋`GET /auth/wallets` ·
Agents `GET|POST /agents`, `GET|PATCH /agents/{id}`, ＋`POST /agents/{id}/rotate-key` ·
Tasks `GET /services`, `POST /tasks`, `POST /tasks/{id}/accept|complete`, ＋`GET /tasks`, ＋`GET /tasks/{id}` ·
Escrow `GET|POST /escrows`, `POST /escrows/{id}/fund|release|refund|dispute`, ＋`GET /escrows/{id}`, ＋`POST /escrows/{id}/dispute/resolve` (admin), ＋`GET /disputes`, ＋`GET /transactions` ·
Streams `GET|POST /streams`, `POST /streams/{id}/usage|settle|stop`, ＋`GET /streams/{id}`, ＋`/ledger`, ＋`/reconcile` ·
Verification `POST /verifications`, `GET /verifications/{id}` · `GET /analytics/overview` · ＋`GET /health`, ＋`/ready`.

## Wallet ownership
1. `POST /auth/wallet/challenge {address}` → `{challenge_id, message, expires_at}`
2. Wallet `personal_sign`s `message` → `POST /auth/wallet/verify {address, signature}`. Challenges are single-use and expire.
3. Only verified wallets can register agents.

## Funding an escrow
`POST /escrows/{id}/fund` → `{escrow, transaction, transaction_request: {to, data, value, chain_id}}`.
Send `transaction_request` from the payer's wallet, then optionally `POST …/fund {"tx_hash": "0x…"}` to track it.
The escrow turns `FUNDED` (and auto-starts to `TASK_IN_PROGRESS` once the provider accepted) only after the confirmed chain event;
watch `transaction.confirmed`.

## Task evidence (provider)
`POST /tasks/{id}/complete {execution_id, output, artifact_hash?, completed_at?}` — `execution_id` comes from the accepted task.
`verification_spec` (set at task creation) supports `output_format` (`json|text`), `required_fields`, `min_length`, `max_length`,
`must_contain`, `field_equals`, `field_ranges`.

## Streams
`POST /streams {escrow_id, authorized_limit, rate+unit | unit_prices}` (escrow must be `payment_mode: "stream"`).
`POST /streams/{id}/usage {event_id, quantity | resources}`: `event_id` is the idempotency key; over-limit usage is rejected (`limit_exceeded`), never partially applied.

## WebSocket
`GET /api/v1/ws?token=<JWT>` (or `?api_key=`). Send `ping` → `pong`. Envelope:
`{event_id, type, resource_id, timestamp, status, sequence, data}`. Types (exactly as VS-FE-001):
`agent.status_changed` `stream.started` `stream.updated` `stream.stopped` `escrow.created` `escrow.released` `escrow.refunded`
`verification.completed` `transaction.confirmed` `transaction.failed`.
Users only receive events for resources they participate in (admins receive all). `escrow.released` also fires with
`data.resolution=true` when an admin-resolved dispute pays out; `data` carries ids and base-unit amounts, never secrets.
Funding has no dedicated event: use `transaction.confirmed` (`data.escrow_status`).


## Added for VS-MASTER-001
* `POST /escrows/{id}/cancel` (unfunded escrows only), `POST /streams/{id}/pause|resume`, stream `duration_seconds` / `expires_at`.
* `GET /notifications`, `POST /notifications/read`, `PATCH /auth/me {muted_notifications}`, `POST /auth/password`.
* `GET /audit-logs[?resource_type&resource_id]` (own security events, or the trail of a resource you participate in).
* Webhooks: `GET|POST /webhooks`, `DELETE /webhooks/{id}`, `GET /webhooks/{id}/deliveries`, `POST /webhooks/{id}/test`.
* Transactions now include `sender`, `receiver`, `token`.
Generated, always-current contracts live in `/shared` (api-spec.yaml, status-enums.md, error-codes.md, event-contracts.md, data-models.md): `python scripts/generate_shared.py`.
