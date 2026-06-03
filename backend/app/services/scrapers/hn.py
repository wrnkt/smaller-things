"""
services/scrapers/hn.py

Hacker News scraper via the official Algolia API (free, no key needed).
Targets Ask HN, Show HN, and top-level comments on relevant stories.

Config shape:
  {
    "type": "top",          # "top" | "ask_hn" | "show_hn" | "search"
    "search_query": "",     # used when type="search"
    "min_points": 100,
    "limit": 30,
    "include_comments": true,
    "min_comment_points": 20,
    "max_comments_per_story": 5,
    "tags": []              # optional HN tags filter, e.g. ["productivity"]
  }

Good search queries for different topics:
  - "productivity tip"
  - "sleep health"
  - "personal finance advice"
  - "cooking tip"
  - "focus deep work"
  - "relationship communication"

Dependencies: httpx (already in requirements)
"""
import time
import logging
from typing import Generator

import httpx

logger = logging.getLogger(__name__)

HN_ALGOLIA = "https://hn.algolia.com/api/v1"
HN_API     = "https://hacker-news.firebaseio.com/v0"


def _algolia_search(
    query:      str  = "",
    tags:       str  = "story",          # "story", "ask_hn", "show_hn"
    min_points: int  = 100,
    limit:      int  = 30,
    extra_tags: list = None,
) -> list[dict]:
    params = {
        "hitsPerPage": limit,
        "numericFilters": f"points>={min_points}",
        "tags":           tags,
    }
    if extra_tags:
        params["tags"] += "," + ",".join(extra_tags)
    if query:
        params["query"] = query

    endpoint = f"{HN_ALGOLIA}/search" if query else f"{HN_ALGOLIA}/search_by_date"
    try:
        resp = httpx.get(endpoint, params=params, timeout=15)
        resp.raise_for_status()
        return resp.json().get("hits", [])
    except Exception as e:
        logger.error(f"HN Algolia search failed: {e}")
        return []


def _get_item(item_id: int) -> dict:
    try:
        resp = httpx.get(f"{HN_API}/item/{item_id}.json", timeout=10)
        return resp.json() or {}
    except Exception:
        return {}


def _top_comments(story_id: int, max_comments: int, min_points: int) -> list[dict]:
    """Fetch top-level comments with enough points."""
    item = _get_item(story_id)
    kid_ids = (item.get("kids") or [])[:max_comments * 3]  # fetch extra to filter
    comments = []

    for kid_id in kid_ids:
        if len(comments) >= max_comments:
            break
        comment = _get_item(kid_id)
        text  = (comment.get("text") or "").strip()
        score = comment.get("score", 0) or 0

        # Strip HTML
        import re
        text = re.sub(r"<[^>]+>", " ", text)
        text = re.sub(r"\s+", " ", text).strip()

        if text and score >= min_points and len(text.split()) >= 20:
            comments.append({
                "text":  text,
                "score": score,
                "id":    kid_id,
            })
        time.sleep(0.1)

    return comments


def scrape_hn(
    type:                 str  = "top",
    search_query:         str  = "",
    min_points:           int  = 100,
    limit:                int  = 30,
    include_comments:     bool = True,
    min_comment_points:   int  = 20,
    max_comments_per_story: int = 5,
    tags:                 list = None,
) -> Generator[dict, None, None]:

    # Map type to Algolia tags
    tag_map = {
        "top":      "front_page",
        "ask_hn":   "ask_hn",
        "show_hn":  "show_hn",
        "search":   "story",
    }
    algolia_tag = tag_map.get(type, "story")
    query       = search_query if type == "search" else ""

    hits = _algolia_search(
        query=query,
        tags=algolia_tag,
        min_points=min_points,
        limit=limit,
        extra_tags=tags,
    )
    logger.info(f"HN ({type}): {len(hits)} stories fetched")

    for hit in hits:
        story_id    = hit.get("objectID") or hit.get("story_id")
        title       = hit.get("title", "")
        story_text  = hit.get("story_text") or hit.get("text") or ""
        url         = hit.get("url") or f"https://news.ycombinator.com/item?id={story_id}"
        hn_url      = f"https://news.ycombinator.com/item?id={story_id}"
        points      = hit.get("points", 0)

        # Strip HTML
        import re
        story_text = re.sub(r"<[^>]+>", " ", story_text)
        story_text = re.sub(r"\s+", " ", story_text).strip()

        # Yield the story itself (Ask HN posts often have great text)
        if story_text and len(story_text.split()) >= 20:
            yield {
                "text":        f"{title}\n\n{story_text}",
                "source_url":  hn_url,
                "source_meta": {
                    "title":  title,
                    "points": points,
                    "type":   f"hn_{type}",
                    "hn_url": hn_url,
                },
            }
        elif title and len(title.split()) >= 6:
            # Just the title for link posts — useful as a signal but often too short
            yield {
                "text":        title,
                "source_url":  url,
                "source_meta": {"title": title, "points": points, "type": "hn_title"},
            }

        # Top comments
        if include_comments and story_id:
            try:
                story_id_int = int(story_id)
                comments = _top_comments(story_id_int, max_comments_per_story, min_comment_points)
                for c in comments:
                    yield {
                        "text":        c["text"],
                        "source_url":  hn_url,
                        "source_meta": {
                            "parent_title": title,
                            "points":       c["score"],
                            "type":         "hn_comment",
                            "comment_id":   c["id"],
                        },
                    }
            except (ValueError, TypeError):
                pass

        time.sleep(0.5)
