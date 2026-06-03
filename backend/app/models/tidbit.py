from sqlalchemy import Column, Integer, String, DateTime, Text, Table, ForeignKey
from sqlalchemy.sql import func
from ..database import Base


class Tidbit(Base):
    __tablename__ = "tidbits"

    id         = Column(Integer, primary_key=True, index=True)
    title      = Column(String, nullable=False)
    body       = Column(Text, nullable=False)
    topic      = Column(String, nullable=False, index=True)
    type       = Column(String, nullable=False)            # How-To | Habit | Mindset Shift | Fact
    status     = Column(String, default="draft", index=True)  # draft | published
    source     = Column(String, nullable=True)             # URL or attribution
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())


class UserTidbitAction(Base):
    """Tracks per-user done/saved/skipped for feed personalization."""
    __tablename__ = "user_tidbit_actions"

    id         = Column(Integer, primary_key=True, index=True)
    user_id    = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    tidbit_id  = Column(Integer, ForeignKey("tidbits.id"), nullable=False, index=True)
    action     = Column(String, nullable=False)            # done | saved | skipped
    created_at = Column(DateTime(timezone=True), server_default=func.now())
