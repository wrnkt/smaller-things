from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from pydantic import BaseModel
from ..database import get_db
from ..models.tidbit import Tidbit
from ..auth import get_current_user, require_admin
from ..models.user import User

router = APIRouter(prefix="/tidbits", tags=["tidbits"])


class TidbitIn(BaseModel):
    title: str
    body: str
    topic: str
    type: str
    status: str = "draft"
    source: Optional[str] = None


class TidbitOut(BaseModel):
    id: int
    title: str
    body: str
    topic: str
    type: str
    status: str
    source: Optional[str]
    created_at: str

    class Config:
        from_attributes = True


@router.get("/", response_model=List[TidbitOut])
def list_tidbits(
    status: Optional[str] = Query(None),
    topic: Optional[str] = Query(None),
    skip: int = 0,
    limit: int = 50,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    q = db.query(Tidbit)
    if status:
        q = q.filter(Tidbit.status == status)
    if topic:
        q = q.filter(Tidbit.topic == topic)
    return [_out(t) for t in q.offset(skip).limit(limit).all()]


@router.post("/", response_model=TidbitOut, status_code=201)
def create_tidbit(data: TidbitIn, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    t = Tidbit(**data.model_dump())
    db.add(t)
    db.commit()
    db.refresh(t)
    return _out(t)


@router.patch("/{tidbit_id}", response_model=TidbitOut)
def update_tidbit(tidbit_id: int, data: TidbitIn, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    t = db.query(Tidbit).filter(Tidbit.id == tidbit_id).first()
    if not t:
        raise HTTPException(404, "Tidbit not found")
    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(t, k, v)
    db.commit()
    db.refresh(t)
    return _out(t)


@router.delete("/{tidbit_id}", status_code=204)
def delete_tidbit(tidbit_id: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    t = db.query(Tidbit).filter(Tidbit.id == tidbit_id).first()
    if not t:
        raise HTTPException(404, "Tidbit not found")
    db.delete(t)
    db.commit()


def _out(t: Tidbit) -> dict:
    return {
        "id": t.id, "title": t.title, "body": t.body,
        "topic": t.topic, "type": t.type, "status": t.status,
        "source": t.source,
        "created_at": t.created_at.isoformat() if t.created_at else "",
    }
