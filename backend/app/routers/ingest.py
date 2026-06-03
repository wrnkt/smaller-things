"""
routers/ingest.py

Admin-only endpoints for managing ingest sources and triggering/monitoring jobs.

POST   /ingest/sources          — add a source
GET    /ingest/sources          — list all sources
PATCH  /ingest/sources/{id}     — update source config
DELETE /ingest/sources/{id}     — remove source
POST   /ingest/sources/{id}/run — trigger a job now (async background)
GET    /ingest/jobs             — list recent jobs
GET    /ingest/jobs/{id}        — job detail + stats
GET    /ingest/candidates/{job_id} — raw candidates for a job
"""
import asyncio
import logging
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks
from sqlalchemy.orm import Session
from pydantic import BaseModel
from datetime import datetime, timezone

from ..database import get_db
from ..auth import require_admin
from ..models.ingest import IngestSource, IngestJob, IngestCandidate
from ..services.pipeline import run_job

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/ingest", tags=["ingest"])


# ── Pydantic schemas ──────────────────────────────────────────────────────────

class SourceIn(BaseModel):
    name:        str
    source_type: str          # reddit | youtube | book | rss | hn
    config:      dict
    topics:      List[str] = []
    enabled:     bool = True
    schedule:    str = "weekly"  # daily | weekly | manual


class SourceOut(BaseModel):
    id:          int
    name:        str
    source_type: str
    config:      dict
    topics:      List[str]
    enabled:     bool
    schedule:    str
    last_run_at: Optional[str]
    created_at:  str


class JobOut(BaseModel):
    id:              int
    source_id:       int
    source_name:     Optional[str]
    status:          str
    candidates_raw:  int
    candidates_kept: int
    tidbits_created: int
    error_log:       Optional[str]
    started_at:      Optional[str]
    finished_at:     Optional[str]
    created_at:      str


# ── Sources ───────────────────────────────────────────────────────────────────

@router.get("/sources", response_model=List[SourceOut])
def list_sources(db: Session = Depends(get_db), _=Depends(require_admin)):
    return [_source_out(s) for s in db.query(IngestSource).order_by(IngestSource.created_at.desc()).all()]


@router.post("/sources", response_model=SourceOut, status_code=201)
def create_source(data: SourceIn, db: Session = Depends(get_db), _=Depends(require_admin)):
    if data.source_type not in ("reddit", "youtube", "book", "rss", "hn",
                                  "instagram", "podcast", "twitter", "substack", "wikipedia"):
        raise HTTPException(400, f"Unknown source_type: {data.source_type}")
    s = IngestSource(**data.model_dump())
    db.add(s)
    db.commit()
    db.refresh(s)
    return _source_out(s)


@router.patch("/sources/{source_id}", response_model=SourceOut)
def update_source(source_id: int, data: SourceIn, db: Session = Depends(get_db), _=Depends(require_admin)):
    s = _get_source(source_id, db)
    for k, v in data.model_dump().items():
        setattr(s, k, v)
    db.commit()
    db.refresh(s)
    return _source_out(s)


@router.delete("/sources/{source_id}", status_code=204)
def delete_source(source_id: int, db: Session = Depends(get_db), _=Depends(require_admin)):
    s = _get_source(source_id, db)
    db.delete(s)
    db.commit()


# ── Run a job ─────────────────────────────────────────────────────────────────

@router.post("/sources/{source_id}/run", response_model=JobOut)
def trigger_job(
    source_id: int,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    _=Depends(require_admin),
):
    s = _get_source(source_id, db)
    if not s.enabled:
        raise HTTPException(400, "Source is disabled")

    # Check no job already running for this source
    running = db.query(IngestJob).filter(
        IngestJob.source_id == source_id,
        IngestJob.status == "running",
    ).first()
    if running:
        raise HTTPException(409, f"Job {running.id} is already running for this source")

    job = IngestJob(source_id=source_id, status="pending")
    db.add(job)
    db.commit()
    db.refresh(job)

    # Run in background so the HTTP response returns immediately
    background_tasks.add_task(_bg_run_job, job.id)

    return _job_out(job, source_name=s.name)


def _bg_run_job(job_id: int):
    """Background task wrapper — creates its own DB session."""
    from ..database import SessionLocal
    db = SessionLocal()
    try:
        asyncio.run(run_job(job_id, db))
    except Exception as e:
        logger.error(f"Background job {job_id} error: {e}")
    finally:
        db.close()


# ── Jobs ──────────────────────────────────────────────────────────────────────

@router.get("/jobs", response_model=List[JobOut])
def list_jobs(
    source_id: Optional[int] = None,
    status: Optional[str] = None,
    limit: int = 50,
    db: Session = Depends(get_db),
    _=Depends(require_admin),
):
    q = db.query(IngestJob).order_by(IngestJob.created_at.desc())
    if source_id: q = q.filter(IngestJob.source_id == source_id)
    if status:    q = q.filter(IngestJob.status == status)
    jobs = q.limit(limit).all()

    source_names = {
        s.id: s.name
        for s in db.query(IngestSource).filter(
            IngestSource.id.in_([j.source_id for j in jobs])
        ).all()
    }
    return [_job_out(j, source_name=source_names.get(j.source_id)) for j in jobs]


@router.get("/jobs/{job_id}", response_model=JobOut)
def get_job(job_id: int, db: Session = Depends(get_db), _=Depends(require_admin)):
    job = db.query(IngestJob).filter(IngestJob.id == job_id).first()
    if not job:
        raise HTTPException(404, "Job not found")
    source = db.query(IngestSource).filter(IngestSource.id == job.source_id).first()
    return _job_out(job, source_name=source.name if source else None)


@router.get("/candidates/{job_id}")
def list_candidates(job_id: int, db: Session = Depends(get_db), _=Depends(require_admin)):
    candidates = db.query(IngestCandidate).filter(IngestCandidate.job_id == job_id).all()
    return [
        {
            "id":          c.id,
            "status":      c.status,
            "raw_text":    c.raw_text[:300],
            "source_url":  c.source_url,
            "source_meta": c.source_meta,
            "tidbit_id":   c.tidbit_id,
        }
        for c in candidates
    ]


# ── Helpers ───────────────────────────────────────────────────────────────────

def _get_source(source_id: int, db: Session) -> IngestSource:
    s = db.query(IngestSource).filter(IngestSource.id == source_id).first()
    if not s:
        raise HTTPException(404, "Source not found")
    return s


def _ts(dt) -> Optional[str]:
    return dt.isoformat() if dt else None


def _source_out(s: IngestSource) -> dict:
    return {
        "id": s.id, "name": s.name, "source_type": s.source_type,
        "config": s.config, "topics": s.topics or [],
        "enabled": s.enabled, "schedule": s.schedule,
        "last_run_at": _ts(s.last_run_at),
        "created_at":  _ts(s.created_at),
    }


def _job_out(j: IngestJob, source_name: Optional[str] = None) -> dict:
    return {
        "id": j.id, "source_id": j.source_id, "source_name": source_name,
        "status": j.status,
        "candidates_raw":  j.candidates_raw  or 0,
        "candidates_kept": j.candidates_kept or 0,
        "tidbits_created": j.tidbits_created or 0,
        "error_log":   j.error_log,
        "started_at":  _ts(j.started_at),
        "finished_at": _ts(j.finished_at),
        "created_at":  _ts(j.created_at),
    }
