# Security documentation

**No independent security review or audit has taken place. Do not describe this system as production-secure or audited.**

## Controls implemented
| Area | Control |
|---|---|
| Passwords | scrypt (N=2^14), constant-time verify, uniform timing for unknown users |
| Sessions | HS256 JWT (typ + exp required; `none`/forged/expired/wrong-type tokens rejected; role read from the database, never the token); bearer header (no cookies, so no CSRF surface) |
| Wallets | Never collects keys. Signature challenge: single-use nonce, expiry, atomic consume, signer must equal address, one account per verified wallet |
| API keys | Per-agent, shown once, stored as SHA-256 hash, rotatable; an agent key can act only for its agent and never as admin |
| Authorization | Ownership checked server-side on every resource; non-participants get 404 (no existence leak); admin-only dispute resolution |
| Financial | Exact integers; append-only ledger; idempotent usage; row locks; hard limits; duplicate-settlement guards in DB and contract; spending policies |
| Input | Pydantic strict schemas (`extra=forbid`), float money rejected, endpoint URL restrictions, DB-refused values (NUL bytes) mapped to 422 |
| Abuse | Rate limiting (in-process or shared Redis; fails open if Redis is down), idempotency keys |
| Webhooks | HMAC-SHA256 signatures with a derived secret shown once, no redirects followed, bounded retries, delivery log, https required in production |
| Browser | React escaping (XSS test), security headers via Next config, no secrets in client bundle, tokens in sessionStorage only |
| Contracts | Access control, pause, reentrancy guard, CEI, nonce/limit enforcement, two-step ownership |
| Secrets | `.env.example` only; keys via environment/secret manager |

## Validation performed (see TESTING_QA_REPORT)
SQL-injection strings, XSS payloads (API and browser), token forgery/tampering/`alg:none`, mass assignment, privilege escalation via claims, replayed signatures and nonces, authorization failures between users, secret leakage in responses, oversized/malformed bodies, rate limiting (in-process and Redis), webhook signature verification, reentrancy on contracts, concurrency on stream usage.

## Findings
| # | Finding | Status |
|---|---|---|
| 1 | NUL byte in a path/query value caused a 500 on PostgreSQL (found by the injection test) | Fixed: DB `DataError` -> 422 |
| 2 | Chain ids above 32 bits overflowed an INTEGER column | Fixed: BIGINT |

## Residual risks
Operator key is a hot key (can drive lifecycle state, not redirect funds); contracts unaudited; in-process WebSocket hub is single-instance; reorg handling covers only events shallower than `CHAIN_CONFIRMATIONS`; webhook delivery does not resolve DNS to block private ranges (literal-IP/localhost checks only in production); Lighthouse/axe automated checks do not replace manual accessibility review.
