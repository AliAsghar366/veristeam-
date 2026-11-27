# Contracts

`src/` AgentRegistry, EscrowManager, PaymentStream, VerificationRegistry (Solidity 0.8.24, dependency-free access control / pause / reentrancy guard).

## Test layers
| Layer | Command | Status in this repo |
|---|---|---|
| Executed EVM tests (py-evm) | `pytest tests/contracts` (repo root) | run in CI of this repo; covers funding, unauthorized release, invalid transitions, duplicate settlement, refunds, overspending, reentrancy, pause, cancel, ownership |
| Foundry tests | `forge install foundry-rs/forge-std && forge test` (from `contracts/`) | `test/EscrowManager.t.sol` **compiles against forge-std v1.9.4** (verified with solc 0.8.24) but could not be *executed* here because the Foundry binary was unavailable. Run it before relying on it. |

`scripts/compile_contracts.py` regenerates `app/blockchain/abi/*.json`; `scripts/deploy_contracts.py` deploys (Avalanche Fuji by default; Cancun EVM target).
Contracts are unaudited: testnet only.
