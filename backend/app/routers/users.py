from typing import List
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from pydantic import BaseModel
from ..database import get_db
from ..models.user import User
from ..auth import get_current_user

router = APIRouter(prefix="/users", tags=["users"])


class PrefsUpdate(BaseModel):
    topics: List[str]


class UserOut(BaseModel):
    id: int
    email: str
    plan: str
    topics: List[str]
    is_admin: bool


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    return _out(current_user)


@router.patch("/me/topics", response_model=UserOut)
def update_topics(prefs: PrefsUpdate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    current_user.topics = prefs.topics
    db.commit()
    db.refresh(current_user)
    return _out(current_user)


def _out(u: User) -> dict:
    return {"id": u.id, "email": u.email, "plan": u.plan, "topics": u.topics or [], "is_admin": u.is_admin}
