# Smart contract documentation (Solidity 0.8.24, unaudited, testnet only)

| Contract | Purpose | Key invariants |
|---|---|---|
| `EscrowManager` | Holds deposits; lifecycle state machine; release, refund, dispute resolution, cancel, stream payouts | Provider cannot release by claiming completion (needs operator-set `SETTLEMENT_AUTHORIZED`); `released + refunded <= amount`; checks-effects-interactions + reentrancy guard; refund only after deadline or rejection window; funds only go to recorded payer/provider |
| `PaymentStream` | Authorizes metered sessions against a streaming escrow | Cumulative settlement monotonic, sequential nonce, never above `authorizedLimit`; sum of stream limits <= deposit |
| `VerificationRegistry` | Records proof references | One proof per (task, execution); an artifact hash can bind to one task only |
| `AgentRegistry` | Anchors agent identity (wallet, metadata hash, status) | Operator-only writes, unique ids |

Roles: `owner` (pause, role admin, two-step transfer), `operators` (lifecycle), `arbiter` (dispute resolution; defaults to owner). All state-changing functions honor the emergency `pause`. Events: see `shared/event-contracts.md`.

**Tests executed:** `tests/contracts/test_contracts_evm.py` (17 tests on py-evm: funding, unauthorized release, invalid transitions, duplicate settlement, refunds, rejection window, dispute split, pause, cancel, reentrancy with a malicious payee, stream limits/nonces/overspend, verification replay, registries, ownership). Foundry tests in `contracts/test` compile against forge-std v1.9.4 but were **not executed** (no Foundry binary available). Not deployed to Base Sepolia by this repository's CI: run `scripts/deploy_contracts.py` with a funded testnet key. Never deploy unaudited contracts to mainnet.
