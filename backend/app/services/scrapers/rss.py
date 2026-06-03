"""
services/scrapers/rss.py

RSS and Atom feed scraper. Works for:
  - Newsletters (Substack, Beehiiv, ConvertKit, Ghost)
  - Blogs (WordPress, Medium, personal sites)
  - Podcasts (show notes only — see podcast.py for audio)
  - News feeds

Config shape:
  {
    "url": "https://jamesclear.com/feed",
    "max_items": 20,
    "min_content_words": 50,       # skip very short items
    "include_summary": true,        # use <description> if no full content
    "since_days": 30                # only pull items from last N days (0 = all)
  }

Dependencies:
  feedparser>=6.0.11
"""
import logging
import time
from datetime import datetime, timezone, timedelta
from typing import Generator

import httpx

logger = logging.getLogger(__name__)


def _parse_feed(url: str) -> list[dict]:
    try:
        import feedparser
    except ImportError:
        logger.error("feedparser not installed. Run: pip install feedparser")
        return []

    try:
        # feedparser can parse from URL directly but using httpx gives us
        # better timeout / error handling
        resp = httpx.get(url, timeout=20, follow_redirects=True,
                         headers={"User-Agent": "smaller-things-bot/1.0"})
        resp.raise_for_status()
        feed = feedparser.parse(resp.text)
        return feed.entries or []
    except Exception as e:
        logger.error(f"RSS fetch failed for {url}: {e}")
        return []


def _entry_text(entry: dict, include_summary: bool) -> str:
    """Extract the best available text from an RSS entry."""
    # Prefer full content over summary
    content = ""
    if hasattr(entry, "content") and entry.content:
        content = entry.content[0].get("value", "")
    elif hasattr(entry, "summary"):
        content = entry.summary or ""
    elif include_summary and hasattr(entry, "description"):
        content = entry.description or ""

    # Strip HTML tags
    import re
    content = re.sub(r"<[^>]+>", " ", content)
    content = re.sub(r"\s+", " ", content).strip()
    return content


def _entry_date(entry: dict) -> datetime | None:
    import time as time_mod
    for field in ("published_parsed", "updated_parsed", "created_parsed"):
        val = getattr(entry, field, None)
        if val:
            try:
                return datetime(*val[:6], tzinfo=timezone.utc)
            except Exception:
                pass
    return None


def scrape_rss(
    url: str,
    max_items: int = 20,
    min_content_words: int = 50,
    include_summary: bool = True,
    since_days: int = 0,
) -> Generator[dict, None, None]:
    entries = _parse_feed(url)
    if not entries:
        return

    cutoff = None
    if since_days > 0:
        cutoff = datetime.now(timezone.utc) - timedelta(days=since_days)

    logger.info(f"RSS {url}: {len(entries)} entries fetched")
    yielded = 0

    for entry in entries:
        if yielded >= max_items:
            break

        # Date filter
        if cutoff:
            entry_date = _entry_date(entry)
            if entry_date and entry_date < cutoff:
                continue

        text = _entry_text(entry, include_summary)
        if len(text.split()) < min_content_words:
            continue

        title = getattr(entry, "title", "") or ""
        link  = getattr(entry, "link",  "") or url

        # Prepend title so the tidbit generator has context
        full_text = f"{title}\n\n{text}" if title else text

        yield {
            "text":        full_text,
            "source_url":  link,
            "source_meta": {
                "title":      title,
                "feed_url":   url,
                "published":  str(_entry_date(entry) or ""),
                "type":       "rss",
            },
        }
        yielded += 1

    logger.info(f"RSS {url}: yielded {yielded} candidates")
