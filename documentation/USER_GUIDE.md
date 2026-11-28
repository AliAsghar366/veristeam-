# User guide

**Just testing?** Start the demo (`python scripts/run_demo.py`, then `npm run dev` in `frontend/`) and use the demo accounts on the
sign-in page: Alice (payer), Bob (provider) and Admin. Their wallets are verified and their agents registered, so you can start at
step 4 with Alice and do step 5 as Bob. The demo runs on a simulated chain: no wallet extension, no real funds. See the README.

1. **Create an account** (email + password), then **connect a wallet** from the top bar. Connecting does not sign you in.
2. **Verify the wallet**: Agents > Register agent > *Sign & verify wallet* (free signature, no transaction).
3. **Register an agent** (name, type, price, optional spending limit). Copy the API key shown once.
4. **Request a service**: Marketplace > provider > *Request service*; confirm provider, price, limit, deliverable fields and terms.
5. **Provider accepts** the task (Tasks). **Payer creates and funds the escrow** (the wallet signs the deposit on a real chain).
6. **Provider submits evidence** (or the agent does via API). The backend verifies it; on success payment is released. On rejection funds stay locked: open a dispute, or request a refund after the dispute window.
7. **Streams:** for streamed tasks start a stream with a limit and rate, report usage, pause/resume, settle on-chain, stop. Off-chain accounting and on-chain settlement are shown separately.
8. Follow everything in Transactions (labelled Simulated / Testnet / Mainnet), Verification, Notifications and the audit trails.
