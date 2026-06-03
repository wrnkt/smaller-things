"""
services/scrapers/twitter.py

Twitter/X thread scraper.

Strategy (in priority order — use whichever works in your environment):
  1. Nitter instances (public mirrors, no login) — most reliable
  2. ThreadReaderApp unroll API — great for long threads
  3. twscrape (no official API needed, uses guest tokens)

Config shape:
  {
    "mode": "accounts",            # "accounts" | "urls" | "search"
    "accounts": ["hubermanlab", "naval", "paulg"],
    "urls": ["https://x.com/user/status/..."],
    "search_query": "productivity tip",
    "max_tweets": 20,
    "min_length": 80,              # min chars for a tweet/thread to be considered
    "nitter_instance": "https://nitter.net"
  }

Suggested accounts for each topic:
  Productivity: naval, paulg, david_perell, tferriss
  Health:       hubermanlab, attiamd, peterattiamd
  Finance:      morganhousel, m_franceschet
  Food:         samin_nosrat, kenji_lopez_alt
  Sleep:        matthewwalker9

Dependencies:
  httpx>=0.27  (already in requirements)
  beautifulsoup4>=4.12 (already in requirements)
"""
import re
import time
import logging
from typing import Generator

import httpx
from bs4 import BeautifulSoup

logger = logging.getLogger(__name__)

# Public Nitter instances — try in order
NITTER_INSTANCES = [
    "https://nitter.net",
    "https://nitter.it",
    "https://nitter.nl",
    "https://nitter.1d4.us",
]


def _working_nitter() -> str | None:
    """Find a responsive Nitter instance."""
    for instance in NITTER_INSTANCES:
        try:
            r = httpx.get(instance, timeout=5)
            if r.status_code == 200:
                return instance
        except Exception:
            continue
    return None


def _nitter_profile_tweets(instance: str, username: str, max_tweets: int) -> list[dict]:
    """Scrape tweets from a user's profile via Nitter."""
    url = f"{instance}/{username.lstrip('@')}"
    try:
        resp = httpx.get(url, timeout=15,
                         headers={"User-Agent": "smaller-things-bot/1.0"},
                         follow_redirects=True)
        resp.raise_for_status()
    except Exception as e:
        logger.warning(f"Nitter profile fetch failed for @{username}: {e}")
        return []

    soup   = BeautifulSoup(resp.text, "html.parser")
    tweets = []

    for item in soup.select(".timeline-item")[:max_tweets * 2]:  # fetch extra, filter later
        content_el = item.select_one(".tweet-content")
        if not content_el:
            continue
        text = content_el.get_text(separator=" ").strip()
        link_el = item.select_one("a.tweet-link")
        link    = (instance + link_el["href"]) if link_el and link_el.get("href") else url

        tweets.append({"text": text, "url": link, "username": username})
        if len(tweets) >= max_tweets:
            break

    return tweets


def _threadreader_unroll(tweet_url: str) -> str | None:
    """
    Use ThreadReaderApp to get full thread text.
    Works by constructing the threadreader URL from the tweet ID.
    """
    m = re.search(r"/status/(\d+)", tweet_url)
    if not m:
        return None
    tweet_id = m.group(1)
    tr_url = f"https://threadreaderapp.com/thread/{tweet_id}.html"
    try:
        resp = httpx.get(tr_url, timeout=15,
                         headers={"User-Agent": "smaller-things-bot/1.0"},
                         follow_redirects=True)
        resp.raise_for_status()
        soup = BeautifulSoup(resp.text, "html.parser")
        # Main thread content
        content = soup.select_one(".content-wrapper") or soup.select_one("article")
        if content:
            return content.get_text(separator=" ").strip()
    except Exception as e:
        logger.warning(f"ThreadReader unroll failed for {tweet_url}: {e}")
    return None


def _is_thread(text: str) -> bool:
    """Heuristic: a thread is usually longer or contains numbered markers."""
    return len(text.split()) > 60 or bool(re.search(r"\b[1-9]\s*/\s*\d+\b|\b[1-9]\.\s", text))


def scrape_twitter_accounts(
    accounts:    list[str],
    max_tweets:  int = 10,
    min_length:  int = 80,
    nitter_instance: str = "",
) -> Generator[dict, None, None]:
    instance = nitter_instance or _working_nitter()
    if not instance:
        logger.error("No working Nitter instance found. Twitter scraping skipped.")
        return

    logger.info(f"Using Nitter instance: {instance}")

    for account in accounts:
        logger.info(f"Twitter: scraping @{account}")
        tweets = _nitter_profile_tweets(instance, account, max_tweets)

        for tw in tweets:
            text = tw["text"]
            if len(text) < min_length:
                continue

            # For threads, try to get full unrolled text
            if _is_thread(text):
                full = _threadreader_unroll(tw["url"])
                if full and len(full.split()) > len(text.split()):
                    text = full

            yield {
                "text":        text,
                "source_url":  tw["url"],
                "source_meta": {
                    "username": account,
                    "type":     "thread" if _is_thread(text) else "tweet",
                },
            }

        time.sleep(2)


def scrape_twitter_urls(
    urls:       list[str],
    min_length: int = 80,
) -> Generator[dict, None, None]:
    for url in urls:
        full = _threadreader_unroll(url)
        if full and len(full) >= min_length:
            yield {
                "text":        full,
                "source_url":  url,
                "source_meta": {"type": "thread", "source": "threadreader"},
            }
        time.sleep(1)


def scrape_twitter(config: dict) -> Generator[dict, None, None]:
    mode        = config.get("mode", "accounts")
    max_tweets  = config.get("max_tweets", 10)
    min_length  = config.get("min_length", 80)
    nitter      = config.get("nitter_instance", "")

    if mode == "accounts" or config.get("accounts"):
        yield from scrape_twitter_accounts(
            accounts=config.get("accounts", []),
            max_tweets=max_tweets,
            min_length=min_length,
            nitter_instance=nitter,
        )

    if mode == "urls" or config.get("urls"):
        yield from scrape_twitter_urls(
            urls=config.get("urls", []),
            min_length=min_length,
        )
