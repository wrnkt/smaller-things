"""
models/ingest.py

Two tables:
  - IngestSource: a configured source (e.g. "r/productivity", a YouTube channel, an ebook file)
  - IngestJob:    a single run of a source scrape — tracks status, candidate count, error log
  - IngestCandidate: raw extracted text before Claude processes it
"""
from sqlalchemy import Column, Integer, String, Text, DateTime, Boolean, Float, ForeignKey, JSON
from sqlalchemy.sql import func
from ..database import Base


class IngestSource(Base):
    __tablename__ = "ingest_sources"

    id          = Column(Integer, primary_key=True, index=True)
    name        = Column(String, nullable=False)           # Human label, e.g. "r/productivity"
    source_type = Column(String, nullable=False, index=True)  # reddit | youtube | book | rss | hn
    config      = Column(JSON, nullable=False)             # Type-specific config (see below)
    topics      = Column(JSON, default=list)               # Default topics to tag tidbits from this source
    enabled     = Column(Boolean, default=True)
    schedule    = Column(String, default="weekly")         # daily | weekly | manual
    last_run_at = Column(DateTime(timezone=True), nullable=True)
    created_at  = Column(DateTime(timezone=True), server_default=func.now())

    # Config shapes by type:
    # reddit:  { "subreddit": "productivity", "sort": "top", "time_filter": "week", "min_score": 500, "limit": 50 }
    # youtube: { "channel_id": "UCxxxx", "channel_name": "Ali Abdaal", "max_videos": 10, "language": "en" }
    # book:    { "file_path": "/uploads/books/atomic_habits.epub", "format": "epub", "author": "James Clear", "title": "Atomic Habits" }
    # rss:     { "url": "https://jamesclear.com/feed", "max_items": 20 }
    # hn:      { "type": "ask_hn|show_hn|top", "min_points": 100, "limit": 30 }


class IngestJob(Base):
    __tablename__ = "ingest_jobs"

    id              = Column(Integer, primary_key=True, index=True)
    source_id       = Column(Integer, ForeignKey("ingest_sources.id"), nullable=False, index=True)
    status          = Column(String, default="pending", index=True)  # pending | running | done | failed
    candidates_raw  = Column(Integer, default=0)   # how many raw items were scraped
    candidates_kept = Column(Integer, default=0)   # after local filter
    tidbits_created = Column(Integer, default=0)   # after Claude generation
    error_log       = Column(Text, nullable=True)
    started_at      = Column(DateTime(timezone=True), nullable=True)
    finished_at     = Column(DateTime(timezone=True), nullable=True)
    created_at      = Column(DateTime(timezone=True), server_default=func.now())


class IngestCandidate(Base):
    """Raw text extracted from a source, before Claude processes it."""
    __tablename__ = "ingest_candidates"

    id          = Column(Integer, primary_key=True, index=True)
    job_id      = Column(Integer, ForeignKey("ingest_jobs.id"), nullable=False, index=True)
    source_id   = Column(Integer, ForeignKey("ingest_sources.id"), nullable=False, index=True)
    raw_text    = Column(Text, nullable=False)
    source_url  = Column(String, nullable=True)
    source_meta = Column(JSON, default=dict)        # title, author, score, etc.
    content_hash= Column(String, nullable=True, index=True)  # for dedup
    status      = Column(String, default="pending") # pending | processed | skipped | failed
    tidbit_id   = Column(Integer, ForeignKey("tidbits.id"), nullable=True)  # set after generation
    created_at  = Column(DateTime(timezone=True), server_default=func.now())
