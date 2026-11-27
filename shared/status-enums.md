# Status enums

Generated from `app/models/enums.py`. These values are the integration contract between backend, contracts and frontend.

## AgentStatus

`pending`, `active`, `suspended`, `inactive`

## DisputeStatus

`open`, `resolved`

## EscrowStatus

`CREATED`, `FUNDED`, `TASK_IN_PROGRESS`, `AWAITING_VERIFICATION`, `VERIFIED`, `SETTLEMENT_AUTHORIZED`, `RELEASED`, `REJECTED`, `DISPUTED`, `RESOLUTION`, `REFUNDED`, `CANCELLED`

## LedgerEventType

`usage`, `settlement`, `adjustment`

## PaymentMode

`fixed`, `stream`

## Role

`developer`, `admin`

## StreamStatus

`active`, `paused`, `limit_reached`, `stopped`

## TaskStatus

`requested`, `accepted`, `in_progress`, `submitted`, `verified`, `settled`, `rejected`, `disputed`, `refunded`, `resolved`, `expired`, `cancelled`

## TxStatus

`submitted`, `pending`, `confirmed`, `failed`

## VerificationMethod

`deterministic`, `payer_approval`, `tee`, `zktls`

## VerificationStatus

`pending`, `verified`, `rejected`, `expired`, `disputed`

## Escrow on-chain index mapping (EscrowManager.Status)

| uint8 | status |
|---|---|
| 1 | `CREATED` |
| 2 | `FUNDED` |
| 3 | `TASK_IN_PROGRESS` |
| 4 | `AWAITING_VERIFICATION` |
| 5 | `VERIFIED` |
| 6 | `SETTLEMENT_AUTHORIZED` |
| 7 | `RELEASED` |
| 8 | `REJECTED` |
| 9 | `DISPUTED` |
| 10 | `RESOLUTION` |
| 11 | `REFUNDED` |
| 12 | `CANCELLED` |
