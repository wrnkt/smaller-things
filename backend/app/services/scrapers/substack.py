"""
services/scrapers/substack.py

Substack scraper — public posts only.

Two approaches:
  1. RSS feed (fastest): every Substack has /feed — e.g. jamesclear.substack.com/feed
  2. Direct HTML scraping: for posts not fully included in RSS

Config shape:
  {
    "publication": "jamesclear",        # subdomain on substack.com
    "custom_domain": "jamesclear.com",  # if they use a custom domain (optional)
    "max_posts": 10,
    "min_words": 150,
    "since_days": 60
  }

Suggested Substacks:
  - James Clear (productivity):  jamesclear.substack.com
  - Morgan Housel (finance):     morganhousel.substack.com
  - Lenny's Newsletter (product):lennys-newsletter.substack.com
  - The Hustle (business):       thehustle.substack.com
  - Farnam Street (thinking):    fs.blog/feed (custom domain)

Dependencies:
  feedparser>=6.0.11
  beautifulsoup4>=4.12
  httpx (already in requirements)
"""
import re
import time
import logging
from typing import Generator
from datetime import datetime, timezone, timedelta

import httpx
from bs4 import BeautifulSoup

logger = logging.getLogger(__name__)


def _substack_rss_url(publication: str, custom_domain: str = "") -> str:
    if custom_domain:
        return f"https://{custom_domain}/feed"
    return f"https://{publication}.substack.com/feed"


def _substack_archive_url(publication: str, custom_domain: str = "") -> str:
    if custom_domain:
        return f"https://{custom_domain}/archive"
    return f"https://{publication}.substack.com/archive"


def _scrape_post_content(url: str) -> str | None:
    """Fetch and extract main content from a Substack post page."""
    try:
        resp = httpx.get(url, timeout=15,
                         headers={"User-Agent": "smaller-things-bot/1.0"},
                         follow_redirects=True)
        resp.raise_for_status()
    except Exception as e:
        logger.warning(f"Post fetch failed: {url} — {e}")
        return None

    soup = BeautifulSoup(resp.text, "html.parser")

    # Substack uses .available-content or .body for post body
    for selector in [".available-content", ".post-content", "article .body", ".markup"]:
        el = soup.select_one(selector)
        if el:
            text = el.get_text(separator=" ").strip()
            text = re.sub(r"\s+", " ", text)
            return text

    return None


def scrape_substack(
    publication:  str  = "",
    custom_domain: str = "",
    max_posts:    int  = 10,
    min_words:    int  = 150,
    since_days:   int  = 60,
    full_content: bool = False,   # if True, fetch each post page (slower but more content)
) -> Generator[dict, None, None]:

    if not publication and not custom_domain:
        logger.error("Substack scraper needs 'publication' or 'custom_domain'")
        return

    # Use RSS as primary source
    rss_url = _substack_rss_url(publication, custom_domain)
    logger.info(f"Substack: fetching RSS {rss_url}")

    try:
        import feedparser
    except ImportError:
        logger.error("feedparser not installed")
        return

    try:
        resp = httpx.get(rss_url, timeout=20, follow_redirects=True,
                         headers={"User-Agent": "smaller-things-bot/1.0"})
        resp.raise_for_status()
        feed    = feedparser.parse(resp.text)
        entries = feed.entries[:max_posts]
    except Exception as e:
        logger.error(f"Substack RSS failed: {e}")
        return

    cutoff = datetime.now(timezone.utc) - timedelta(days=since_days) if since_days else None
    logger.info(f"Substack {publication or custom_domain}: {len(entries)} entries")

    for entry in entries:
        title   = getattr(entry, "title",   "") or ""
        link    = getattr(entry, "link",    "") or ""
        summary = getattr(entry, "summary", "") or ""

        # Strip HTML from RSS summary
        summary = re.sub(r"<[^>]+>", " ", summary)
        summary = re.sub(r"\s+", " ", summary).strip()

        # Date filter
        if cutoff and hasattr(entry, "published_parsed") and entry.published_parsed:
            try:
                pub = datetime(*entry.published_parsed[:6], tzinfo=timezone.utc)
                if pub < cutoff:
                    continue
            except Exception:
                pass

        # Optionally fetch full content from the post page
        if full_content and link:
            logger.info(f"  Fetching full post: {title[:60]}")
            content = _scrape_post_content(link)
            text    = f"{title}\n\n{content}" if content else f"{title}\n\n{summary}"
            time.sleep(1.5)
        else:
            text = f"{title}\n\n{summary}"

        if len(text.split()) < min_words:
            continue

        # Chunk long posts into ~200-word segments
        words = text.split()
        chunk_size = 200
        for i in range(0, len(words), chunk_size):
            chunk = " ".join(words[i : i + chunk_size])
            yield {
                "text":        chunk,
                "source_url":  link,
                "source_meta": {
                    "title":       title,
                    "publication": publication or custom_domain,
                    "type":        "substack",
                    "chunk":       i // chunk_size,
                },
            }
