from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.dependencies import get_principal
from app.core.permissions import Principal
from app.db import get_db
from app.services import analytics_service

router = APIRouter(prefix="/analytics", tags=["Analytics"])


@router.get("/overview", summary="Dashboard overview")
def overview(principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    return analytics_service.overview(db, principal)
