from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.dependencies import get_principal
from app.core.errors import NotFound
from app.core.idempotency import IdempotentRoute
from app.core.permissions import Principal
from app.db import get_db
from app.schemas.serializers import verification_out
from app.schemas.verification import VerificationCreate, VerificationOut
from app.services import task_service, verification_service
from app.services.chain_service import maybe_sync

router = APIRouter(prefix="/verifications", tags=["Verification"], route_class=IdempotentRoute)


@router.post("", response_model=VerificationOut, status_code=201, summary="Create verification")
def create(body: VerificationCreate, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    v = verification_service.create_verification(db, principal, body.task_id)
    maybe_sync(db)
    db.commit()
    return verification_out(v)


@router.get("/{verification_id}", response_model=VerificationOut, summary="Retrieve result")
def get(verification_id: str, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    v = verification_service.get_verification(db, verification_id)
    task_service.visible_task(db, principal, v.task_id)  # participants only
    return verification_out(v)
