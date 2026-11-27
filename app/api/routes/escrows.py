from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.dependencies import Pagination, get_principal, page
from app.core.idempotency import IdempotentRoute
from app.core.permissions import Principal
from app.db import get_db
from app.models.entities import Transaction
from app.schemas.escrow import (
    DisputeOut, DisputeResolve, EscrowAction, EscrowCreate, EscrowDispute, EscrowFund, EscrowOut,
)
from app.schemas.serializers import dispute_out, escrow_out, tx_out
from app.services import dispute_service, escrow_service
from app.services.chain_service import maybe_sync

router = APIRouter(tags=["Escrow"], route_class=IdempotentRoute)


@router.get("/escrows", summary="List escrows")
def list_escrows(status: str | None = None, p: Pagination = Depends(), principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    items, total = escrow_service.list_escrows(db, principal, status=status, limit=p.limit, offset=p.offset)
    return page([escrow_out(e) for e in items], total, p)


@router.post("/escrows", response_model=EscrowOut, status_code=201, summary="Create escrow")
def create_escrow(body: EscrowCreate, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    esc = escrow_service.create_escrow(db, principal, body)
    maybe_sync(db)
    db.commit()
    return escrow_out(esc)


@router.get("/escrows/{escrow_id}", response_model=EscrowOut, summary="Escrow details")
def get_escrow(escrow_id: str, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    return escrow_out(escrow_service.visible_escrow(db, principal, escrow_id))


@router.post("/escrows/{escrow_id}/fund", response_model=EscrowAction, summary="Initiate funding")
def fund(escrow_id: str, body: EscrowFund | None = None, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    esc, tx, request, approval = escrow_service.fund_escrow(db, principal, escrow_id, body.tx_hash if body else None)
    maybe_sync(db)
    db.commit()
    return EscrowAction(escrow=escrow_out(esc), transaction=tx_out(tx, db) if tx else None, transaction_request=request, approval_request=approval)


@router.post("/escrows/{escrow_id}/release", response_model=EscrowAction, summary="Request authorized release")
def release(escrow_id: str, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    esc, tx = escrow_service.release_escrow(db, principal, escrow_id)
    maybe_sync(db)
    db.commit()
    return EscrowAction(escrow=escrow_out(esc), transaction=tx_out(tx, db) if tx else None)


@router.post("/escrows/{escrow_id}/refund", response_model=EscrowAction, summary="Request refund")
def refund(escrow_id: str, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    esc, tx = escrow_service.refund_escrow(db, principal, escrow_id)
    maybe_sync(db)
    db.commit()
    return EscrowAction(escrow=escrow_out(esc), transaction=tx_out(tx, db))


@router.post("/escrows/{escrow_id}/cancel", response_model=EscrowAction, summary="Cancel an unfunded escrow")
def cancel(escrow_id: str, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    esc = escrow_service.cancel_escrow(db, principal, escrow_id)
    maybe_sync(db)
    db.commit()
    return EscrowAction(escrow=escrow_out(esc))


@router.post("/escrows/{escrow_id}/dispute", response_model=DisputeOut, status_code=201, summary="Open dispute")
def dispute(escrow_id: str, body: EscrowDispute, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    d = dispute_service.open_dispute(db, principal, escrow_id, body.reason)
    maybe_sync(db)
    db.commit()
    return dispute_out(d)


@router.post("/escrows/{escrow_id}/dispute/resolve", response_model=DisputeOut, summary="Resolve dispute (admin)")
def resolve(escrow_id: str, body: DisputeResolve, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    d = dispute_service.resolve_dispute(db, principal, escrow_id, body.provider_amount, body.note)
    maybe_sync(db)
    db.commit()
    return dispute_out(d)


@router.get("/disputes", summary="List disputes")
def disputes(p: Pagination = Depends(), principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    items, total = dispute_service.list_disputes(db, principal, limit=p.limit, offset=p.offset)
    return page([dispute_out(d) for d in items], total, p)


@router.post("/transactions/sync", summary="Apply newly confirmed chain events now")
def sync_chain(principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    """Lets a client that just saw a transaction receipt refresh backend state without waiting for the listener poll."""
    from app.blockchain.event_listener import ChainSync

    applied = ChainSync(db).run_until_idle()
    db.commit()
    return {"applied": applied}


@router.get("/transactions", summary="List blockchain transactions")
def transactions(escrow_id: str | None = None, p: Pagination = Depends(), principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    q = select(Transaction)
    if escrow_id:
        escrow_service.visible_escrow(db, principal, escrow_id)  # authorization check
        q = q.where(Transaction.escrow_id == escrow_id)
    rows = list(db.scalars(q.order_by(Transaction.created_at.desc())))
    if not escrow_id and not principal.is_admin:
        rows = [t for t in rows if principal.user_id in (t.audience or [])]
    total = len(rows)
    return page([tx_out(t, db) for t in rows[p.offset : p.offset + p.limit]], total, p)
