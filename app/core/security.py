"""Passwords, JWTs, API keys and wallet-signature verification. No private keys are ever handled."""
from __future__ import annotations

import base64
import hashlib
import hmac
import os
import secrets
from datetime import timedelta

import jwt
from eth_account import Account
from eth_account.messages import encode_defunct
from eth_utils import is_address, to_checksum_address

from app.core.config import get_settings
from app.core.errors import Unauthorized, Unprocessable
from app.utils.ids import utcnow

_SCRYPT_N, _SCRYPT_R, _SCRYPT_P = 2**14, 8, 1


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    dk = hashlib.scrypt(password.encode(), salt=salt, n=_SCRYPT_N, r=_SCRYPT_R, p=_SCRYPT_P, dklen=32)
    return "scrypt${}${}${}${}${}".format(
        _SCRYPT_N, _SCRYPT_R, _SCRYPT_P, base64.b64encode(salt).decode(), base64.b64encode(dk).decode()
    )


def verify_password(password: str, stored: str) -> bool:
    try:
        _, n, r, p, salt_b64, dk_b64 = stored.split("$")
        salt, expected = base64.b64decode(salt_b64), base64.b64decode(dk_b64)
        dk = hashlib.scrypt(password.encode(), salt=salt, n=int(n), r=int(r), p=int(p), dklen=len(expected))
    except Exception:
        return False
    return hmac.compare_digest(dk, expected)


# --- JWT ---------------------------------------------------------------------------------

def create_access_token(user_id: str, role: str) -> tuple[str, int]:
    s = get_settings()
    expires = utcnow() + timedelta(minutes=s.access_token_minutes)
    token = jwt.encode(
        {"sub": user_id, "role": role, "exp": expires, "iat": utcnow(), "typ": "access"},
        s.jwt_secret,
        algorithm=s.jwt_algorithm,
    )
    return token, s.access_token_minutes * 60


def decode_access_token(token: str) -> dict:
    s = get_settings()
    try:
        claims = jwt.decode(token, s.jwt_secret, algorithms=[s.jwt_algorithm], options={"require": ["exp", "sub"]})
    except jwt.PyJWTError:
        raise Unauthorized("Invalid or expired token") from None
    if claims.get("typ") != "access":
        raise Unauthorized("Invalid token type")
    return claims


# --- Agent API keys (stored hashed; shown once) -----------------------------------------------

def generate_api_key() -> tuple[str, str, str]:
    """Returns (plaintext, sha256 hash, display prefix)."""
    secret = secrets.token_urlsafe(32)
    plaintext = f"vsk_{secret}"
    return plaintext, hash_api_key(plaintext), plaintext[:12]


def hash_api_key(key: str) -> str:
    return hashlib.sha256(key.encode()).hexdigest()


# --- Wallets ---------------------------------------------------------------------------------

def normalize_address(address: str) -> str:
    if not isinstance(address, str) or not is_address(address):
        raise Unprocessable("Invalid wallet address", code="invalid_address")
    return to_checksum_address(address)


def build_challenge_message(*, address: str, nonce: str, chain_id: int, expires_at) -> str:
    return (
        "VeriStream wallet verification\n"
        f"Address: {address}\n"
        f"Chain ID: {chain_id}\n"
        f"Nonce: {nonce}\n"
        f"Expires: {expires_at.strftime('%Y-%m-%dT%H:%M:%SZ')}\n"
        "Signing this message proves wallet ownership and does not authorize any transaction."
    )


def recover_signer(message: str, signature: str) -> str | None:
    try:
        return Account.recover_message(encode_defunct(text=message), signature=signature)
    except Exception:
        return None


def new_nonce() -> str:
    return secrets.token_hex(16)
