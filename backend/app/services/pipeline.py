"""
services/pipeline.py

Orchestrates a full ingest job:
  source → scrape → filter → Claude generate → save as draft tidbits

Each step is checkpointed so a failed job can be resumed or debugged.
"""
import logging
from datetime import datetime, timezone
from sqlalchemy.orm import Session

from ..models.ingest import IngestSource, IngestJob, IngestCandidate
from ..models.tidbit import Tidbit
from .filter import filter_candidate, content_hash
from .ai import generate_tidbit

logger = logging.getLogger(__name__)


# ── Scraper dispatch ──────────────────────────────────────────────────────────

def _run_scraper(source: IngestSource):
    """Returns a generator of raw candidate dicts based on source type."""
    cfg = source.config or {}
    stype = source.source_type

    if stype == "reddit":
        from .scrapers.reddit import scrape_subreddit
        return scrape_subreddit(
            subreddit=cfg.get("subreddit", "productivity"),
            sort=cfg.get("sort", "top"),
            time_filter=cfg.get("time_filter", "week"),
            min_score=cfg.get("min_score", 200),
            limit=cfg.get("limit", 50),
            include_comments=cfg.get("include_comments", True),
            max_comments_per_post=cfg.get("max_comments_per_post", 5),
        )

    elif stype == "book":
        from .scrapers.books import scrape_book
        return scrape_book(
            file_path=cfg.get("file_path", ""),
            title=cfg.get("title", ""),
            author=cfg.get("author", ""),
        )

    elif stype == "youtube":
        from .scrapers.youtube import scrape_youtube_channel, scrape_youtube_video
        if cfg.get("channel_id"):
            return scrape_youtube_channel(
                channel_id=cfg["channel_id"],
                channel_name=cfg.get("channel_name", ""),
                max_videos=cfg.get("max_videos", 5),
                language=cfg.get("language", "en"),
            )
        elif cfg.get("video_id"):
            return scrape_youtube_video(
                video_id_or_url=cfg["video_id"],
                channel_name=cfg.get("channel_name", ""),
                language=cfg.get("language", "en"),
            )
        else:
            return iter([])

    elif stype == "instagram":
        from .scrapers.instagram import scrape_instagram
        return scrape_instagram(cfg)

    elif stype == "rss":
        from .scrapers.rss import scrape_rss
        return scrape_rss(
            url               = cfg.get("url", ""),
            max_items         = cfg.get("max_items", 20),
            min_content_words = cfg.get("min_content_words", 50),
            include_summary   = cfg.get("include_summary", True),
            since_days        = cfg.get("since_days", 30),
        )

    elif stype == "podcast":
        from .scrapers.podcast import scrape_podcast
        return scrape_podcast(
            rss_url         = cfg.get("rss_url", ""),
            max_episodes    = cfg.get("max_episodes", 5),
            mode            = cfg.get("mode", "show_notes"),
            min_notes_words = cfg.get("min_notes_words", 100),
            whisper_model   = cfg.get("whisper_model", "tiny"),
        )

    elif stype == "twitter":
        from .scrapers.twitter import scrape_twitter
        return scrape_twitter(cfg)

    elif stype == "substack":
        from .scrapers.substack import scrape_substack
        return scrape_substack(
            publication   = cfg.get("publication", ""),
            custom_domain = cfg.get("custom_domain", ""),
            max_posts     = cfg.get("max_posts", 10),
            min_words     = cfg.get("min_words", 150),
            since_days    = cfg.get("since_days", 60),
            full_content  = cfg.get("full_content", False),
        )

    elif stype == "hn":
        from .scrapers.hn import scrape_hn
        return scrape_hn(
            type                   = cfg.get("type", "top"),
            search_query           = cfg.get("search_query", ""),
            min_points             = cfg.get("min_points", 100),
            limit                  = cfg.get("limit", 30),
            include_comments       = cfg.get("include_comments", True),
            min_comment_points     = cfg.get("min_comment_points", 20),
            max_comments_per_story = cfg.get("max_comments_per_story", 5),
            tags                   = cfg.get("tags", []),
        )

    elif stype == "wikipedia":
        from .scrapers.wikipedia import scrape_wikipedia
        return scrape_wikipedia(
            mode        = cfg.get("mode", "did_you_know"),
            categories  = cfg.get("categories", []),
            articles    = cfg.get("articles", []),
            max_items   = cfg.get("max_items", 20),
            language    = cfg.get("language", "en"),
            chunk_words = cfg.get("chunk_words", 150),
        )

    else:
        logger.warning(f"Unknown source type: {stype}")
        return iter([])


# ── Claude prompt per source type ─────────────────────────────────────────────

def _infer_tidbit_type(text: str) -> str:
    t = text.lower()
    if any(w in t for w in ["you should", "always", "never", "every day", "habit"]):
        return "Habit"
    if any(w in t for w in ["study", "research", "found", "percent", "actually"]):
        return "Fact"
    if any(w in t for w in ["instead", "mindset", "think about", "perspective", "realise", "realize"]):
        return "Mindset Shift"
    return "How-To"


async def _generate_from_candidate(candidate_text: str, topics: list[str]) -> dict | None:
    """
    Ask Claude to convert a raw text chunk into a tidbit.
    Returns {"title", "body", "topic", "type"} or None on failure.
    """
    topic_hint = topics[0] if topics else "Productivity"
    tidbit_type = _infer_tidbit_type(candidate_text)

    import anthropic
    from ..config import settings

    client = anthropic.Anthropic(api_key=settings.ANTHROPIC_API_KEY)

    prompt = f"""You are extracting actionable knowledge from source text.

Source text:
\"\"\"
{candidate_text[:800]}
\"\"\"

Extract or rewrite ONE actionable tidbit from this text.
- Title: under 10 words, punchy
- Body: 2–3 sentences, specific, immediately actionable
- Topic: pick the best fit from {topics or ['Health','Home','Productivity','Finance','Relationships','Food','Sleep','Focus','Cooking']}
- Type: {tidbit_type}

If the source text contains no useful actionable insight, respond with exactly: SKIP

Otherwise respond ONLY with valid JSON, no markdown:
{{"title":"...","body":"...","topic":"...","type":"{tidbit_type}"}}"""

    try:
        msg = client.messages.create(
            model="claude-haiku-4-5-20251001",  # cheapest model — just reformatting
            max_tokens=300,
            messages=[{"role": "user", "content": prompt}],
        )
        raw = msg.content[0].text.strip()
        if raw == "SKIP":
            return None
        import json
        return json.loads(raw)
    except Exception as e:
        logger.warning(f"Generation failed: {e}")
        return None


# ── Main job runner ───────────────────────────────────────────────────────────

async def run_job(job_id: int, db: Session) -> IngestJob:
    job = db.query(IngestJob).filter(IngestJob.id == job_id).first()
    if not job:
        raise ValueError(f"Job {job_id} not found")

    source = db.query(IngestSource).filter(IngestSource.id == job.source_id).first()
    if not source:
        raise ValueError(f"Source {job.source_id} not found")

    # Mark running
    job.status = "running"
    job.started_at = datetime.now(timezone.utc)
    db.commit()

    # Load existing hashes for dedup
    existing_hashes = {
        row[0] for row in db.query(IngestCandidate.content_hash)
        .filter(IngestCandidate.content_hash.isnot(None)).all()
    }

    raw_count = 0
    kept_count = 0
    created_count = 0
    errors = []

    try:
        scraper = _run_scraper(source)

        for raw in scraper:
            raw_count += 1
            text = raw.get("text", "").strip()
            if not text:
                continue

            h = content_hash(text)
            passes, reason, score = filter_candidate(text, existing_hashes)

            if not passes:
                logger.debug(f"Filtered out ({reason}): {text[:60]}...")
                continue

            existing_hashes.add(h)
            kept_count += 1

            # Save candidate
            candidate = IngestCandidate(
                job_id=job.id,
                source_id=source.id,
                raw_text=text,
                source_url=raw.get("source_url"),
                source_meta=raw.get("source_meta", {}),
                content_hash=h,
                status="pending",
            )
            db.add(candidate)
            db.commit()
            db.refresh(candidate)

            # Generate tidbit with Claude
            result = await _generate_from_candidate(text, source.topics or [])
            if result is None:
                candidate.status = "skipped"
                db.commit()
                continue

            # Save as draft tidbit
            tidbit = Tidbit(
                title=result["title"],
                body=result["body"],
                topic=result.get("topic", (source.topics or ["Productivity"])[0]),
                type=result.get("type", "How-To"),
                status="draft",
                source=raw.get("source_url"),
            )
            db.add(tidbit)
            db.commit()
            db.refresh(tidbit)

            candidate.status = "processed"
            candidate.tidbit_id = tidbit.id
            db.commit()
            created_count += 1

        # Mark done
        job.status = "done"
        job.candidates_raw = raw_count
        job.candidates_kept = kept_count
        job.tidbits_created = created_count
        job.finished_at = datetime.now(timezone.utc)
        source.last_run_at = datetime.now(timezone.utc)
        db.commit()

        logger.info(
            f"Job {job_id} done: {raw_count} raw → {kept_count} kept → {created_count} tidbits created"
        )

    except Exception as e:
        job.status = "failed"
        job.error_log = str(e)
        job.finished_at = datetime.now(timezone.utc)
        db.commit()
        logger.error(f"Job {job_id} failed: {e}")
        raise

    return job
