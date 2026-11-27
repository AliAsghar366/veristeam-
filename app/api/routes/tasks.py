from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.dependencies import Pagination, get_principal, page
from app.core.idempotency import IdempotentRoute
from app.core.permissions import Principal
from app.db import get_db
from app.schemas.serializers import agent_public, task_out, verification_out
from app.schemas.task import TaskComplete, TaskCompleted, TaskCreate, TaskOut
from app.services import agent_service, task_service
from app.services.chain_service import maybe_sync

router = APIRouter(tags=["Tasks"], route_class=IdempotentRoute)


@router.get("/services", summary="Discover services")
def discover(
    category: str | None = None, max_price: str | None = None, q: str | None = Query(None, max_length=100),
    p: Pagination = Depends(), principal: Principal = Depends(get_principal), db: Session = Depends(get_db),
):
    items, total = agent_service.discover_services(db, category=category, max_price=max_price, q=q, limit=p.limit, offset=p.offset)
    return page([agent_public(a) for a in items], total, p)


@router.get("/tasks", summary="List tasks")
def list_tasks(
    status: str | None = None, role: str | None = Query(None, pattern="^(payer|provider)$"),
    p: Pagination = Depends(), principal: Principal = Depends(get_principal), db: Session = Depends(get_db),
):
    items, total = task_service.list_tasks(db, principal, status=status, role=role, limit=p.limit, offset=p.offset)
    return page([task_out(db, t) for t in items], total, p)


@router.post("/tasks", response_model=TaskOut, status_code=201, summary="Create service request")
def create_task(body: TaskCreate, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    task = task_service.create_task(db, principal, body)
    db.commit()
    return task_out(db, task)


@router.get("/tasks/{task_id}", response_model=TaskOut, summary="Task details")
def get_task(task_id: str, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    return task_out(db, task_service.visible_task(db, principal, task_id))


@router.post("/tasks/{task_id}/accept", response_model=TaskOut, summary="Accept task")
def accept_task(task_id: str, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    task = task_service.accept_task(db, principal, task_id)
    maybe_sync(db)
    db.commit()
    return task_out(db, task)


@router.post("/tasks/{task_id}/complete", response_model=TaskCompleted, summary="Submit evidence")
def complete_task(task_id: str, body: TaskComplete, principal: Principal = Depends(get_principal), db: Session = Depends(get_db)):
    task, verification = task_service.complete_task(db, principal, task_id, body)
    maybe_sync(db)
    db.commit()
    return TaskCompleted(task=task_out(db, task), verification=verification_out(verification) if verification else None)
