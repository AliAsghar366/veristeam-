from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.dependencies import Pagination, get_principal, page
from app.core.idempotency import IdempotentRoute
from app.core.permissions import Principal
from app.db import get_db
from app.schemas.serializers import ledger_out, stream_out, tx_out
from app.schemas.stream import SettleOut, StreamCreate, StreamOut, UsageIn, UsageOut
from app.services import payment_service
from app.services.chain_service import maybe_sync
from app.utils.money import format_amount

router = APIRouter(prefix="/streams", tags=["Streams"], route_class=IdempotentRoute)


@router.get("", summary="List streams")
def list_streams(status: str | None = None, p: Pagination = Depends(), principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    items, total = payment_service.list_streams(db, principal, status=status, limit=p.limit, offset=p.offset)
    return page([stream_out(s) for s in items], total, p)


@router.post("", response_model=StreamOut, status_code=201, summary="Create stream")
def create(body: StreamCreate, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    s = payment_service.create_stream(db, principal, body)
    maybe_sync(db)
    db.commit()
    return stream_out(s)


@router.get("/{stream_id}", response_model=StreamOut, summary="Stream details")
def get(stream_id: str, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    return stream_out(payment_service.visible_stream(db, principal, stream_id))


@router.get("/{stream_id}/ledger", summary="Append-only ledger for a stream")
def ledger(stream_id: str, p: Pagination = Depends(), principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    s = payment_service.visible_stream(db, principal, stream_id)
    items, total = payment_service.ledger_for(db, s, limit=p.limit, offset=p.offset)
    return page([ledger_out(e, s.currency) for e in items], total, p)


@router.get("/{stream_id}/reconcile", summary="Recompute balances from the ledger")
def reconcile(stream_id: str, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    return payment_service.reconcile_stream(db, payment_service.visible_stream(db, principal, stream_id))


@router.post("/{stream_id}/usage", response_model=UsageOut, summary="Submit usage")
def usage(stream_id: str, body: UsageIn, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    s, cost, dup = payment_service.record_usage(db, principal, stream_id, body)
    db.commit()
    return UsageOut(stream=stream_out(s), amount=format_amount(cost, s.currency), duplicate=dup)


@router.post("/{stream_id}/settle", response_model=SettleOut, summary="Initiate settlement")
def settle(stream_id: str, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    s, tx = payment_service.settle_stream(db, principal, stream_id)
    maybe_sync(db)
    db.commit()
    return SettleOut(stream=stream_out(s), transaction=tx_out(tx, db))


@router.post("/{stream_id}/stop", response_model=SettleOut, summary="Stop stream")
def stop(stream_id: str, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    s, tx = payment_service.stop_stream(db, principal, stream_id)
    maybe_sync(db)
    db.commit()
    return SettleOut(stream=stream_out(s), transaction=tx_out(tx, db) if tx else None)


@router.post("/{stream_id}/pause", response_model=StreamOut, summary="Pause metering")
def pause(stream_id: str, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    s = payment_service.pause_stream(db, principal, stream_id)
    db.commit()
    return stream_out(s)


@router.post("/{stream_id}/resume", response_model=StreamOut, summary="Resume metering")
def resume(stream_id: str, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    s = payment_service.resume_stream(db, principal, stream_id)
    db.commit()
    return stream_out(s)
