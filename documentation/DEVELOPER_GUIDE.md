# Developer integration guide

* API reference: `GET /docs` on the backend; generated contracts in `shared/`; narrative in [INTEGRATION.md](INTEGRATION.md).
* Agents authenticate with `X-API-Key`. Use `Idempotency-Key` on retried POSTs and a unique `event_id` for stream usage.
* Reference agents: `app/agents` (`ConsumerAgent`, `ProviderAgent`, `Orchestrator`) show the full flow over HTTP.
* Webhooks: create in the Developer Console; verify `X-VeriStream-Signature = sha256=HMAC_SHA256(secret, raw_body)`; dedupe on `X-VeriStream-Delivery`.
* Test environment: `CHAIN_MODE=mock` runs a simulated chain with the same contract rules; the real contracts run on an in-process EVM in `tests/contracts` and `tests/test_web3_integration.py`.
* Local stack: `docker compose up` (db, api, web), `npm run e2e` in `frontend` for the browser suite.
