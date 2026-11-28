"""Application settings (12-factor: everything comes from the environment)."""
from __future__ import annotations

from functools import lru_cache
from typing import Literal

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_INSECURE_SECRET = "dev-insecure-secret-change-me-dev-insecure-secret"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "VeriStream API"
    app_env: Literal["development", "test", "production"] = "development"
    api_prefix: str = "/api/v1"
    cors_origins: list[str] = ["http://localhost:3000"]

    database_url: str = "sqlite:///./veristream.db"
    redis_url: str | None = None

    # --- auth
    jwt_secret: str = _INSECURE_SECRET
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 60
    wallet_challenge_minutes: int = 10

    # --- rate limiting (per client, in-process sliding window)
    rate_limit_enabled: bool = True
    rate_limit_per_minute: int = 240
    rate_limit_auth_per_minute: int = 20

    # --- blockchain
    chain_mode: Literal["mock", "web3"] = "mock"
    # Network configuration is environment-driven. Defaults target Avalanche Fuji C-Chain (hackathon network).
    chain_id: int = 43113
    chain_name: str = "Avalanche Fuji C-Chain"
    chain_rpc_url: str = "https://api.avax-test.network/ext/bc/C/rpc"
    explorer_url: str = "https://explorer-test.avax.network/c-chain"
    native_currency: str = "AVAX"
    native_decimals: int = 18
    is_testnet: bool = True
    # ERC-20 test tokens: {"USDC": {"address": "0x...", "decimals": 6}}. Default = Circle test USDC on Fuji (verified on-chain: symbol USDC, 6 decimals).
    erc20_tokens: dict[str, dict] = {"USDC": {"address": "0x5425890298aed601595a70AB815c96711a31Bc65", "decimals": 6}}
    deployments_dir: str = "deployments"
    operator_private_key: str | None = None  # env only, never committed
    arbiter_private_key: str | None = None  # dispute-resolution key; falls back to operator when unset
    agent_registry_address: str | None = None
    escrow_manager_address: str | None = None
    payment_stream_address: str | None = None
    verification_registry_address: str | None = None
    chain_start_block: int = 0
    chain_confirmations: int = 1
    chain_auto_sync: bool = True  # sync events inline after submitting a tx (mock/dev convenience)
    chain_poll_seconds: float = 4.0
    run_event_listener: bool = False  # run the background listener inside the API process

    # --- demo accounts for testers (simulated chain only; see app/demo.py). Never enable in production.
    demo_accounts: bool = False
    demo_password: str = "veristream-demo-2026"

    # --- business rules
    auto_settle: bool = True  # release immediately once verification authorizes settlement
    verification_inline: bool = True
    max_task_days: int = 30
    dispute_window_seconds: int = 86400  # must match EscrowManager.disputeWindow

    def currencies(self) -> dict[str, int]:
        """Currency symbol -> decimals: the chain's native coin plus configured ERC-20 tokens."""
        return {self.native_currency: self.native_decimals, **{k: int(v["decimals"]) for k, v in self.erc20_tokens.items()}}

    @model_validator(mode="after")
    def _production_guards(self) -> "Settings":
        if self.app_env == "production":
            if self.jwt_secret == _INSECURE_SECRET or len(self.jwt_secret) < 32:
                raise ValueError("JWT_SECRET must be set to a strong value in production")
            if self.chain_mode == "mock":
                raise ValueError("CHAIN_MODE=mock is not allowed in production")
            if self.demo_accounts:
                raise ValueError("DEMO_ACCOUNTS is not allowed in production")
        if self.demo_accounts and self.chain_mode != "mock":
            raise ValueError("DEMO_ACCOUNTS requires CHAIN_MODE=mock: demo wallets are public throw-away keys")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
