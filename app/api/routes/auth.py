from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.dependencies import get_principal, get_user
from app.core.idempotency import IdempotentRoute
from app.core.permissions import Principal
from app.core.security import create_access_token
from app.db import get_db
from app.models.entities import User, Wallet
from app.schemas.auth import (
    LoginIn, RegisterIn, TokenOut, UserOut, WalletChallengeIn, WalletChallengeOut, WalletOut, WalletVerifyIn,
)
from app.schemas.common import iso
from app.services import auth_service

router = APIRouter(prefix="/auth", tags=["Auth"], route_class=IdempotentRoute)


def _user_out(u: User) -> UserOut:
    return UserOut(id=u.id, email=u.email, role=u.role, created_at=iso(u.created_at), muted_notifications=(u.notification_prefs or {}).get("muted", []))


def _wallet_out(w: Wallet) -> WalletOut:
    return WalletOut(id=w.id, address=w.address, chain_id=w.chain_id, verified_at=iso(w.verified_at))


@router.post("/register", response_model=TokenOut, status_code=201, summary="Create developer account")
def register(body: RegisterIn, db: Session = Depends(get_db)):
    user = auth_service.register(db, body.email, body.password)
    token, ttl = create_access_token(user.id, user.role)
    db.commit()
    return TokenOut(access_token=token, expires_in=ttl, user=_user_out(user))


@router.post("/login", response_model=TokenOut, summary="Authenticate")
def login(body: LoginIn, db: Session = Depends(get_db)):
    user, token, ttl = auth_service.login(db, body.email, body.password)
    db.commit()
    return TokenOut(access_token=token, expires_in=ttl, user=_user_out(user))


@router.get("/me", response_model=UserOut, summary="Current account")
def me(user: User = Depends(get_user)):
    return _user_out(user)


@router.post("/wallet/challenge", response_model=WalletChallengeOut, summary="Generate signing challenge")
def wallet_challenge(body: WalletChallengeIn, user: User = Depends(get_user), db: Session = Depends(get_db)):
    ch = auth_service.create_wallet_challenge(db, user, body.address, body.chain_id)
    db.commit()
    return WalletChallengeOut(
        challenge_id=ch.id, address=ch.address, chain_id=ch.chain_id, nonce=ch.nonce, message=ch.message, expires_at=iso(ch.expires_at)
    )


@router.post("/wallet/verify", response_model=WalletOut, summary="Verify wallet signature")
def wallet_verify(body: WalletVerifyIn, user: User = Depends(get_user), db: Session = Depends(get_db)):
    wallet = auth_service.verify_wallet(db, user, body.address, body.signature, body.challenge_id)
    db.commit()
    return _wallet_out(wallet)


@router.get("/wallets", response_model=list[WalletOut], summary="List my wallets")
def my_wallets(user: User = Depends(get_user), db: Session = Depends(get_db)):
    return [_wallet_out(w) for w in db.scalars(select(Wallet).where(Wallet.user_id == user.id))]
