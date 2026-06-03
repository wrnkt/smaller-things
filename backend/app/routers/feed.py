from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel
from ..database import get_db
from ..models.tidbit import Tidbit, UserTidbitAction
from ..models.user import User
from ..auth import get_current_user
from ..config import PLAN_LIMITS

router = APIRouter(prefix="/feed", tags=["feed"])


class ActionRequest(BaseModel):
    action: str   # done | saved | skipped


class TidbitOut(BaseModel):
    id: int
    title: str
    body: str
    topic: str
    type: str


@router.get("/", response_model=List[TidbitOut])
def get_feed(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    limits = PLAN_LIMITS.get(current_user.plan, PLAN_LIMITS["free"])
    daily_limit = limits["daily"]

    # Tidbits already actioned by this user
    actioned_ids = {
        row.tidbit_id
        for row in db.query(UserTidbitAction.tidbit_id)
            .filter(UserTidbitAction.user_id == current_user.id)
            .all()
    }

    q = db.query(Tidbit).filter(Tidbit.status == "published")

    # Filter by user's topic preferences if they have any
    if current_user.topics:
        q = q.filter(Tidbit.topic.in_(current_user.topics))

    tidbits = [t for t in q.order_by(Tidbit.created_at.desc()).all() if t.id not in actioned_ids]

    # Apply daily cap
    tidbits = tidbits[:daily_limit]

    return [{"id": t.id, "title": t.title, "body": t.body, "topic": t.topic, "type": t.type} for t in tidbits]


@router.post("/{tidbit_id}/action")
def record_action(
    tidbit_id: int,
    req: ActionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if req.action not in ("done", "saved", "skipped"):
        raise HTTPException(400, "Invalid action")
    existing = db.query(UserTidbitAction).filter(
        UserTidbitAction.user_id == current_user.id,
        UserTidbitAction.tidbit_id == tidbit_id,
    ).first()
    if existing:
        existing.action = req.action
    else:
        db.add(UserTidbitAction(user_id=current_user.id, tidbit_id=tidbit_id, action=req.action))
    db.commit()
    return {"ok": True}
