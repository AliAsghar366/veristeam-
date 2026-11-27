from __future__ import annotations

from pydantic import EmailStr, Field

from app.schemas.common import Schema


class RegisterIn(Schema):
    email: EmailStr
    password: str = Field(min_length=10, max_length=128)


class LoginIn(Schema):
    email: EmailStr
    password: str = Field(max_length=128)


class UserOut(Schema):
    id: str
    email: str
    role: str
    created_at: str
    muted_notifications: list[str] = []


class TokenOut(Schema):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserOut


class WalletChallengeIn(Schema):
    address: str
    chain_id: int | None = None


class WalletChallengeOut(Schema):
    challenge_id: str
    address: str
    chain_id: int
    nonce: str
    message: str
    expires_at: str


class WalletVerifyIn(Schema):
    address: str
    signature: str = Field(min_length=10, max_length=300)
    challenge_id: str | None = None


class WalletOut(Schema):
    id: str
    address: str
    chain_id: int
    verified_at: str | None
