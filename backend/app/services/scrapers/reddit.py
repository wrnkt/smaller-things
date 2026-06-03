"""
services/scrapers/reddit.py

Uses Reddit's public JSON API — no credentials needed.
Appends .json to any Reddit URL. Respects rate limits with backoff.
"""
import time
import logging
import httpx
from typing import Generator

logger = logging.getLogger(__name__)

HEADERS = {
    "User-Agent": "smaller-things-bot/1.0 (content curation; non-commercial)",
}

SORT_OPTIONS  = ["top", "hot", "new", "rising"]
TIME_FILTERS  = ["day", "week", "month", "year", "all"]


def _reddit_url(subreddit: str, sort: str, time_filter: str, limit: int, after: str = "") -> str:
    base = f"https://www.reddit.com/r/{subreddit}/{sort}.json?limit={limit}&t={time_filter}"
    if after:
        base += f"&after={after}"
    return base


def scrape_subreddit(
    subreddit: str,
    sort: str = "top",
    time_filter: str = "week",
    min_score: int = 200,
    limit: int = 50,
    include_comments: bool = True,
    max_comments_per_post: int = 5,
) -> Generator[dict, None, None]:
    """
    Yields candidate dicts:
      { text, source_url, meta: { title, score, subreddit, type } }
    """
    url = _reddit_url(subreddit, sort, time_filter, limit)

    try:
        resp = httpx.get(url, headers=HEADERS, timeout=15, follow_redirects=True)
        resp.raise_for_status()
        data = resp.json()
    except Exception as e:
        logger.error(f"Reddit fetch failed for r/{subreddit}: {e}")
        return

    posts = data.get("data", {}).get("children", [])
    logger.info(f"r/{subreddit}: fetched {len(posts)} posts")

    for post in posts:
        p = post.get("data", {})
        score = p.get("score", 0)

        if score < min_score:
            continue

        # Self-text posts (text body)
        selftext = (p.get("selftext") or "").strip()
        if selftext and selftext not in ("[deleted]", "[removed]"):
            yield {
                "text": f"{p.get('title', '')}\n\n{selftext}",
                "source_url": f"https://reddit.com{p.get('permalink','')}",
                "source_meta": {
                    "title":     p.get("title"),
                    "score":     score,
                    "subreddit": subreddit,
                    "type":      "post_text",
                    "author":    p.get("author"),
                },
            }
        else:
            # Title-only post (link post) — still useful if well-worded
            title = p.get("title", "").strip()
            if len(title.split()) >= 8:
                yield {
                    "text": title,
                    "source_url": f"https://reddit.com{p.get('permalink','')}",
                    "source_meta": {
                        "title":     title,
                        "score":     score,
                        "subreddit": subreddit,
                        "type":      "post_title",
                        "author":    p.get("author"),
                    },
                }

        # Top comments
        if include_comments:
            time.sleep(0.5)  # polite delay before comment fetch
            yield from _scrape_comments(
                subreddit,
                p.get("id", ""),
                p.get("permalink", ""),
                min_score=max(50, min_score // 5),
                limit=max_comments_per_post,
            )

    time.sleep(1)  # rate limit between subreddits


def _scrape_comments(
    subreddit: str,
    post_id: str,
    permalink: str,
    min_score: int = 50,
    limit: int = 5,
) -> Generator[dict, None, None]:
    url = f"https://www.reddit.com{permalink}.json?limit=25&sort=top"
    try:
        resp = httpx.get(url, headers=HEADERS, timeout=15, follow_redirects=True)
        resp.raise_for_status()
        data = resp.json()
    except Exception as e:
        logger.warning(f"Comment fetch failed for {permalink}: {e}")
        return

    if len(data) < 2:
        return

    comments = data[1].get("data", {}).get("children", [])
    yielded = 0

    for c in comments:
        if yielded >= limit:
            break
        cd = c.get("data", {})
        if cd.get("kind") == "more":
            continue
        body  = (cd.get("body") or "").strip()
        score = cd.get("score", 0)
        if score < min_score or not body or body in ("[deleted]", "[removed]"):
            continue
        yield {
            "text": body,
            "source_url": f"https://reddit.com{permalink}",
            "source_meta": {
                "subreddit": subreddit,
                "post_id":   post_id,
                "score":     score,
                "type":      "comment",
                "author":    cd.get("author"),
            },
        }
        yielded += 1
