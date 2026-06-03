#!/usr/bin/env python3
"""
scripts/run_pipeline.py

Runs all enabled ingest sources on their schedule.
Designed to be called by a cron job or GitHub Actions.

Usage:
  # Run all due sources
  python scripts/run_pipeline.py

  # Run a specific source by ID
  python scripts/run_pipeline.py --source-id 3

  # Dry run (scrape + filter but skip Claude generation)
  python scripts/run_pipeline.py --dry-run

  # Force run all enabled sources regardless of schedule
  python scripts/run_pipeline.py --force
"""
import argparse
import asyncio
import logging
import sys
import os
from datetime import datetime, timezone, timedelta

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger("pipeline")


def is_due(source) -> bool:
    """Check if a source should run based on its schedule."""
    if source.last_run_at is None:
        return True
    now = datetime.now(timezone.utc)
    last = source.last_run_at.replace(tzinfo=timezone.utc) if source.last_run_at.tzinfo is None else source.last_run_at
    if source.schedule == "daily":
        return (now - last) >= timedelta(hours=23)
    elif source.schedule == "weekly":
        return (now - last) >= timedelta(days=6, hours=23)
    elif source.schedule == "manual":
        return False  # never auto-run
    return True


async def main():
    parser = argparse.ArgumentParser(description="Smaller Things ingest pipeline")
    parser.add_argument("--source-id", type=int, help="Run a specific source by ID")
    parser.add_argument("--dry-run",   action="store_true", help="Scrape + filter but don't call Claude or save tidbits")
    parser.add_argument("--force",     action="store_true", help="Ignore schedule, run all enabled sources")
    args = parser.parse_args()

    from app.database import SessionLocal, init_db
    from app.models.ingest import IngestSource, IngestJob
    from app.services.pipeline import run_job

    init_db()
    db = SessionLocal()

    try:
        if args.source_id:
            sources = db.query(IngestSource).filter(IngestSource.id == args.source_id).all()
            if not sources:
                logger.error(f"Source {args.source_id} not found")
                sys.exit(1)
        else:
            sources = db.query(IngestSource).filter(IngestSource.enabled == True).all()

        logger.info(f"Found {len(sources)} enabled source(s)")

        due = [s for s in sources if args.force or is_due(s)]
        logger.info(f"{len(due)} source(s) due to run")

        if not due:
            logger.info("Nothing to do.")
            return

        for source in due:
            logger.info(f"▶ Running source [{source.id}] {source.name} ({source.source_type})")

            if args.dry_run:
                logger.info("  DRY RUN — skipping Claude generation and DB writes")
                from app.services.pipeline import _run_scraper
                from app.services.filter import filter_candidate, content_hash
                scraper = _run_scraper(source)
                raw = kept = 0
                seen = set()
                for item in scraper:
                    raw += 1
                    passes, reason, score = filter_candidate(item.get("text",""), seen)
                    if passes:
                        kept += 1
                        seen.add(content_hash(item.get("text","")))
                    else:
                        logger.debug(f"  filtered ({reason}): {item.get('text','')[:60]}")
                logger.info(f"  DRY RUN result: {raw} raw → {kept} kept (would generate ~{kept} tidbits)")
                continue

            # Real run
            job = IngestJob(source_id=source.id, status="pending")
            db.add(job)
            db.commit()
            db.refresh(job)

            try:
                job = await run_job(job.id, db)
                logger.info(
                    f"  ✓ Job {job.id}: "
                    f"{job.candidates_raw} raw → {job.candidates_kept} kept → "
                    f"{job.tidbits_created} tidbits created"
                )
            except Exception as e:
                logger.error(f"  ✗ Job failed: {e}")

        logger.info("Pipeline complete.")

    finally:
        db.close()


if __name__ == "__main__":
    asyncio.run(main())
