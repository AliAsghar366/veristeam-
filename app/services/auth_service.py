from __future__ import annotations

from datetime import timedelta

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import Conflict, NotFound, Unauthorized, Unprocessable
from app.core.security import (
    build_challenge_message,
    create_access_token,
    hash_password,
    new_nonce,
    normalize_address,
    recover_signer,
    verify_password,
)
from app.models.entities import User, Wallet, WalletChallenge
from app.models.enums import Role
from app.services.audit_service import audit
from app.utils.ids import new_id, utcnow

# Hash verified against when the email is unknown, to keep login timing uniform.
_DUMMY_HASH = hash_password("dummy-password-for-timing")


def register(db: Session, email: str, password: str) -> User:
    email = email.strip().lower()
    if db.scalar(select(User).where(User.email == email)):
        raise Conflict("An account with this email already exists", code="email_taken")
    user = User(id=new_id("usr"), email=email, password_hash=hash_password(password), role=Role.developer.value)
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise Conflict("An account with this email already exists", code="email_taken") from None
    audit(db, user.id, "user.register", "user", user.id)
    return user


def login(db: Session, email: str, password: str) -> tuple[User, str, int]:
    user = db.scalar(select(User).where(User.email == email.strip().lower()))
    ok = verify_password(password, user.password_hash if user else _DUMMY_HASH)
    if not user or not ok:
        raise Unauthorized("Invalid email or password", code="invalid_credentials")
    token, ttl = create_access_token(user.id, user.role)
    audit(db, user.id, "user.login", "user", user.id)
    return user, token, ttl


def create_wallet_challenge(db: Session, user: User, address: str, chain_id: int | None) -> WalletChallenge:
    s = get_settings()
    address = normalize_address(address)
    chain_id = chain_id or s.chain_id
    if chain_id != s.chain_id:
        raise Unprocessable(f"Unsupported chain id {chain_id}", code="unsupported_chain")
    existing = db.scalar(select(Wallet).where(Wallet.address == address, Wallet.chain_id == chain_id))
    if existing and existing.user_id != user.id and existing.verified_at:
        raise Conflict("This wallet is already verified by another account", code="wallet_taken")
    nonce = new_nonce()
    expires = utcnow() + timedelta(minutes=s.wallet_challenge_minutes)
    ch = WalletChallenge(
        id=new_id("chl"),
        user_id=user.id,
        address=address,
        chain_id=chain_id,
        nonce=nonce,
        message=build_challenge_message(address=address, nonce=nonce, chain_id=chain_id, expires_at=expires),
        expires_at=expires,
    )
    db.add(ch)
    db.flush()
    return ch


def verify_wallet(db: Session, user: User, address: str, signature: str, challenge_id: str | None) -> Wallet:
    address = normalize_address(address)
    q = select(WalletChallenge).where(
        WalletChallenge.user_id == user.id, WalletChallenge.address == address, WalletChallenge.used_at.is_(None)
    )
    if challenge_id:
        q = q.where(WalletChallenge.id == challenge_id)
    ch = db.scalar(q.order_by(WalletChallenge.created_at.desc()))
    if not ch:
        raise NotFound("No pending wallet challenge for this address", code="challenge_not_found")
    if ch.expires_at < utcnow():
        raise Unprocessable("Challenge expired; request a new one", code="challenge_expired")

    signer = recover_signer(ch.message, signature)
    if not signer or signer.lower() != address.lower():
        audit(db, user.id, "wallet.verify_failed", "wallet", address)
        db.commit()  # persist the failed attempt
        raise Unauthorized("Signature does not match the wallet address", code="invalid_signature")

    # Atomically consume the nonce so a signature can never be replayed.
    consumed = db.execute(
        update(WalletChallenge).where(WalletChallenge.id == ch.id, WalletChallenge.used_at.is_(None)).values(used_at=utcnow())
    ).rowcount
    if consumed != 1:
        raise Conflict("Challenge already used", code="challenge_used")

    wallet = db.scalar(select(Wallet).where(Wallet.address == address, Wallet.chain_id == ch.chain_id))
    if wallet and wallet.user_id != user.id and wallet.verified_at:
        raise Conflict("This wallet is already verified by another account", code="wallet_taken")
    if not wallet:
        wallet = Wallet(id=new_id("wal"), user_id=user.id, address=address, chain_id=ch.chain_id)
        db.add(wallet)
    wallet.user_id = user.id
    wallet.verified_at = utcnow()
    db.flush()
    audit(db, user.id, "wallet.verified", "wallet", wallet.id, address=address)
    return wallet
