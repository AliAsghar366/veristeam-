# Avalanche Fuji (VS-AVAX-001)

Track positioning: **AI and Agentic AI** (primary), **Payments and Fintech** (secondary), **DeFi** (additional).
VeriStream is autonomous AI-agent payment infrastructure with programmable escrow and verifiable settlement.

## Deployment status (read this first)

| Item | Status |
|---|---|
| Contracts written, compiled for Cancun, tested | **Done** (see Test report) |
| Contracts deployed to Avalanche Fuji | **NOT YET DEPLOYED.** Deployment needs a Fuji key holding faucet AVAX; none was available when this was written. |
| Contract addresses / deployment tx hashes | **None exist yet.** `deployments/43113.json` is created by `scripts/deploy_contracts.py`; until it exists the UI says "No contracts are configured". |
| Demonstration on Fuji | **Not run.** `scripts/fuji_demo.py` is ready and verified against a local chain, not against Fuji. |

**Per section 10 of the addendum the project is not hackathon-ready until a contract is deployed to Fuji and demonstrated.** Nothing in this repository claims otherwise. To finish: fund the deployer from the faucet and run the commands in "Deploy" below (about 5 minutes).

### What was verified against the real Fuji network (read-only)
* The RPC `https://api.avax-test.network/ext/bc/C/rpc` is reachable and reports chain id `0xa869` (43113).
* Fuji test USDC `0x5425890298aed601595a70AB815c96711a31Bc65` has code on Fuji, `symbol() = USDC`, `decimals() = 6` (read with `eth_call`).
* `python scripts/deploy_contracts.py --dry-run` estimated the full deployment at about 4.8 million gas (preflight uses `eth_estimateGas` on the real RPC; no transaction is sent).

## Network configuration (environment-driven)

| Variable | Fuji value |
|---|---|
| `CHAIN_ID` | `43113` (hex `0xA869`) |
| `CHAIN_NAME` | `Avalanche Fuji C-Chain` |
| `CHAIN_RPC_URL` | `https://api.avax-test.network/ext/bc/C/rpc` |
| `EXPLORER_URL` | `https://explorer-test.avax.network/c-chain` (tx links: `/tx/<hash>`, addresses: `/address/<addr>`) |
| `NATIVE_CURRENCY` / `NATIVE_DECIMALS` | `AVAX` / `18` |
| `ERC20_TOKENS` | `{"USDC": {"address": "0x5425890298aed601595a70AB815c96711a31Bc65", "decimals": 6}}` |
| Frontend | `NEXT_PUBLIC_CHAIN_ID`, `NEXT_PUBLIC_CHAIN_NAME`, `NEXT_PUBLIC_CHAIN_RPC_URL`, `NEXT_PUBLIC_EXPLORER_URL`, `NEXT_PUBLIC_NATIVE_CURRENCY` |

Nothing network-specific is hard-coded: the backend serves it all at `GET /api/v1/meta`; the real-chain browser tests run the identical code against a local node by changing only these variables (RPC URL, name, explorer).

## Compiler and EVM target

Avalanche C-Chain supports Cancun. solc 0.8.24 is pinned and **`evm_version = "cancun"` is set explicitly** in `contracts/foundry.toml` and `scripts/compile_contracts.py` (solc 0.8.30 and later default to Prague, so the target must never be left implicit). The compile script records `solc` and `evmVersion` in every ABI artifact, `scripts/deploy_contracts.py` refuses to deploy an artifact that is not Cancun, and `test_contracts_are_compiled_for_cancun` enforces it. Contract tests run before deployment (`deploy_contracts.py` runs `pytest tests/contracts` first and aborts on failure; `--skip-tests` exists but is not recommended).

## Contracts

`EscrowManager.sol` (primary), `PaymentStream.sol`, `VerificationRegistry.sol`, `AgentRegistry.sol` (all deployed by the script).

EscrowManager implements: create escrow **bound to a task id**; fund (native AVAX with `msg.value`, or ERC-20 via `approve` + `transferFrom` with an exact balance-delta check that rejects fee-on-transfer tokens); lock funds; operator-recorded verification (`recordVerification`) and release authorization (`authorizeSettlement`); release to the recipient only after authorization; refund after the deadline or the rejection window; dispute and arbiter resolution; cancel of unfunded escrows. Events: `EscrowCreated(id, payer, provider, taskId, token, amount, deadline, streamMode)`, `EscrowFunded`, `StatusChanged` (every transition), `PaymentReleased`, `PaymentRefunded`, `DisputeOpened`, `DisputeResolved`, `StreamPayout`.
ABIs: `shared/abi/*.json` (ABI only), `app/blockchain/abi/*.json` (ABI + bytecode + compiler metadata), `frontend/src/contracts/abi`.

## Test assets (never assumed)

Faucet assets are testnet tokens with **no real value**; real AVAX/USDC are never used.
1. Native AVAX: request test AVAX from the Avalanche faucet (https://core.app/tools/testnet-faucet/ with a Core account; the faucet's rules and rate limits are its own).
2. Test USDC: https://faucet.circle.com , choose Avalanche Fuji.
3. The dashboard shows the connected wallet's real on-chain AVAX and USDC balances (read from the chain) and these instructions; an escrow cannot be funded without the balance, and the failure is reported rather than simulated.

## Deploy (requires a Fuji key funded by the faucet)

```bash
python scripts/compile_contracts.py
export CHAIN_ID=43113 CHAIN_RPC_URL=https://api.avax-test.network/ext/bc/C/rpc EXPLORER_URL=https://explorer-test.avax.network/c-chain
export DEPLOYER_PRIVATE_KEY=0x...        # funded with >= 0.5 test AVAX
export OPERATOR_ADDRESS=0x...            # backend operator (also needs a little AVAX for gas)
python scripts/deploy_contracts.py --dry-run
python scripts/deploy_contracts.py       # runs contract tests, deploys, waits for receipts, reads state back, writes deployments/43113.json
python scripts/verify_deployment.py      # read-only re-verification against Fuji
```
The script prints the `.env` block (contract addresses, `CHAIN_START_BLOCK`) and explorer links for every contract and deployment transaction. Alternative: `forge script script/Deploy.s.sol --rpc-url fuji --broadcast` (Foundry script is compile-checked only).

## Required demonstration runbook

Prerequisites: the deployment above; backend with `CHAIN_MODE=web3`, `OPERATOR_PRIVATE_KEY` and the printed addresses; frontend `npm run build && npm start`; Core Wallet with test AVAX.
1. Open the app, connect Core Wallet. If it is on another chain a banner appears and **Switch to Avalanche Fuji C-Chain** requests the switch (adding the chain if needed).
2. Dashboard > Network and contracts shows the chain, the **contract addresses** (explorer links) and the **deployment transaction hashes** (explorer links).
3. Register a payer agent and a provider agent (wallet signature verified), request a service, provider accepts.
4. Payer: **Create and fund escrow**. The wallet shows the real deposit transaction; the transaction tray shows hash, explorer link, pending then confirmed (or rejected / reverted).
5. The escrow page shows funds locked and a panel **read directly from the contract**; open the transaction on the Fuji explorer to see the value held by the EscrowManager address.
6. Provider submits the deliverable; the backend verifies it (deterministic checks), the operator records the verification and authorizes settlement, and the contract releases to the recipient.
7. The UI flips to RELEASED only after the confirmed `PaymentReleased` event is indexed; the final transaction has an explorer link; the recipient's balance increases on-chain.
Scripted equivalent with real transactions and explorer links for every step: `python scripts/fuji_demo.py --amount 0.001` (`--token USDC` for the ERC-20 path).

## Test report (executed)

| Suite | Result |
|---|---|
| Contract tests on py-evm, **Cancun target** (`pytest tests/contracts`) | 22 passed: native and ERC-20 lifecycle (approval required, balance-delta check, fee-on-transfer and false-returning tokens rejected), task association, unauthorized release, invalid transitions, duplicate settlement, refunds, disputes, pause, cancel, reentrancy, streams, registries |
| Backend (`pytest`, PostgreSQL 16) | 110 passed; SQLite 108 passed + 2 skipped (PostgreSQL-only concurrency tests) |
| Deployment tooling | `deploy_all`, post-deployment state verification, deployment record, chain-id guard, preflight and the on-chain demo script (native and ERC-20) executed against the real contracts on an in-process EVM |
| Frontend (`vitest`, `tsc`, `next build`) | 8 passed, clean |
| Browser e2e, simulated chain (`npm run e2e`) | 18 passed (labelled Simulated in the UI) |
| **Browser e2e, real blockchain code paths (`npm run e2e:real`)** | **7 passed** against a local Hardhat node with chain id 43113 and Cancun: env-driven network config, contract and deployment-tx visibility with explorer links, wrong-network detection and switch request, real signed deposit locking funds in the deployed contract, verified release paying the recipient, a pending transaction shown as pending, a user-rejected transaction (retry works), a mined-and-reverted transaction (nothing locked, UI does not claim success), ERC-20 approve then deposit then payout |
| Foundry tests (`contracts/test/EscrowManager.t.sol`, `script/Deploy.s.sol`) | **Compile against forge-std v1.9.4; not executed** (no Foundry binary available) |

**The local-node e2e is not Avalanche Fuji.** It proves the application's real-chain code paths (wallet signing, receipts, approvals, rejections, reverts, backend indexing); it does not prove behavior on Fuji itself (gas, finality, public RPC behavior, Core Wallet UI). The first real Fuji transactions will be the missing proof.

Defect found by the real-chain test: when a mined transaction reverted, wagmi's receipt helper threw an RPC error while decoding the revert reason and the UI classified it as a generic failure; it now reads the receipt and reports **reverted**.

## Deliverables checklist (section 8)
| Deliverable | Where |
|---|---|
| Contract source | `contracts/src` |
| Deployment scripts | `scripts/deploy_contracts.py`, `scripts/verify_deployment.py`, `scripts/fuji_demo.py`, `contracts/script/Deploy.s.sol` |
| ABI | `shared/abi`, `app/blockchain/abi`, `frontend/src/contracts/abi` |
| Contract addresses and deployment tx hashes | **pending deployment** (`deployments/43113.json`) |
| Fuji network configuration | this document, `.env.example`, `frontend/.env.example` |
| Explorer links | generated per contract/transaction by the script and shown in the UI |
| Test execution report | above and `TESTING_QA_REPORT.md` |
| Reproduction instructions | runbook above |
