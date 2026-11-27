from __future__ import annotations

from typing import Any

from pydantic import Field

from app.schemas.common import Amount, Schema


class EscrowCreate(Schema):
    task_id: str
    deposit_amount: Amount | None = None  # defaults to the task budget; may not exceed it


class EscrowFund(Schema):
    tx_hash: str | None = Field(default=None, pattern=r"^0x[0-9a-fA-F]{64}$")


class EscrowDispute(Schema):
    reason: str = Field(min_length=5, max_length=2000)


class DisputeResolve(Schema):
    provider_amount: Amount  # share of the unreleased balance paid to the provider; the rest goes to the payer
    note: str | None = Field(default=None, max_length=2000)


class TransactionRequest(Schema):
    """Unsigned transaction the payer's wallet must sign and send (the backend never holds user keys)."""

    to: str
    data: str
    value: str  # decimal wei
    chain_id: int


class EscrowOut(Schema):
    id: str
    task_id: str
    contract_address: str
    chain_id: int
    onchain_id: str
    payer_wallet: str
    provider_wallet: str
    currency: str
    token_address: str | None = None  # None = native coin
    deposit_amount: str
    deposit_amount_base_units: str
    released_amount: str
    refunded_amount: str
    payment_mode: str
    status: str
    deadline: str
    created_at: str
    updated_at: str


class EscrowAction(Schema):
    escrow: EscrowOut
    transaction: "TransactionOut | None" = None
    transaction_request: TransactionRequest | None = None
    approval_request: TransactionRequest | None = None  # ERC-20 escrows: approve the escrow contract first (only when allowance is insufficient)


class TransactionOut(Schema):
    id: str
    escrow_id: str | None
    resource_type: str | None
    resource_id: str | None
    transaction_hash: str | None
    chain_id: int
    transaction_type: str
    amount: str | None
    status: str
    error: str | None
    block_number: int | None
    created_at: str
    sender: str | None = None
    receiver: str | None = None
    token: str = "AVAX"


class DisputeOut(Schema):
    id: str
    task_id: str
    escrow_id: str
    opened_by: str
    reason: str
    status: str
    resolution: dict[str, Any] | None
    created_at: str
    resolved_at: str | None


EscrowAction.model_rebuild()
