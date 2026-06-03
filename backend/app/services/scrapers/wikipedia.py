"""
services/scrapers/wikipedia.py

Wikipedia scraper — targets high-quality, fact-dense content:
  1. Featured articles (FA) — Wikipedia's best, peer-reviewed articles
  2. "Did you know" (DYK) — short interesting facts, already tidbit-shaped
  3. Category pages — pull articles from specific categories
  4. Direct article list — scrape specified article titles

Config shape:
  {
    "mode": "did_you_know",       # "did_you_know" | "featured" | "category" | "articles"
    "categories": ["Health", "Nutrition", "Personal_finance"],
    "articles": ["Sleep", "Exercise", "Compound_interest"],
    "max_items": 20,
    "language": "en",
    "chunk_words": 150             # for long articles, size of each text chunk
  }

Dependencies: httpx (already installed), beautifulsoup4 (already installed)
"""
import re
import time
import logging
from typing import Generator

import httpx
from bs4 import BeautifulSoup

logger = logging.getLogger(__name__)

WP_API = "https://en.wikipedia.org/w/api.php"
WP_URL = "https://en.wikipedia.org/wiki"


def _wp_get(params: dict) -> dict:
    try:
        resp = httpx.get(WP_API, params={**params, "format": "json"}, timeout=15,
                         headers={"User-Agent": "smaller-things-bot/1.0"})
        resp.raise_for_status()
        return resp.json()
    except Exception as e:
        logger.error(f"Wikipedia API error: {e}")
        return {}


def _clean_wiki_text(text: str) -> str:
    text = re.sub(r"\[[\d]+\]", "", text)      # remove citation numbers [1]
    text = re.sub(r"\(listen\)", "", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def _get_article_intro(title: str) -> str | None:
    """Get the introductory section of a Wikipedia article."""
    data = _wp_get({
        "action":      "query",
        "titles":      title,
        "prop":        "extracts",
        "exintro":     True,
        "explaintext": True,
    })
    pages = data.get("query", {}).get("pages", {})
    for page in pages.values():
        extract = page.get("extract", "")
        if extract:
            return _clean_wiki_text(extract)
    return None


def _get_article_full(title: str, chunk_words: int = 150) -> list[str]:
    """Get full article text, return as list of chunks."""
    data = _wp_get({
        "action":      "query",
        "titles":      title,
        "prop":        "extracts",
        "explaintext": True,
    })
    pages = data.get("query", {}).get("pages", {})
    for page in pages.values():
        extract = page.get("extract", "")
        if not extract:
            return []
        text   = _clean_wiki_text(extract)
        words  = text.split()
        chunks = []
        for i in range(0, len(words), chunk_words):
            chunk = " ".join(words[i : i + chunk_words])
            if len(chunk.split()) >= 20:
                chunks.append(chunk)
        return chunks
    return []


def _get_did_you_know(max_items: int = 20) -> Generator[dict, None, None]:
    """
    Fetch items from Wikipedia's 'Did you know' portal.
    These are already short, interesting facts — very tidbit-shaped.
    """
    url = "https://en.wikipedia.org/wiki/Wikipedia:Did_you_know"
    try:
        resp = httpx.get(url, timeout=15, headers={"User-Agent": "smaller-things-bot/1.0"})
        resp.raise_for_status()
    except Exception as e:
        logger.error(f"DYK fetch failed: {e}")
        return

    soup  = BeautifulSoup(resp.text, "html.parser")
    items = soup.select(".did-you-know-content li, #mf-dyk li, .mw-parser-output li")
    count = 0

    for item in items:
        if count >= max_items:
            break
        text = item.get_text(separator=" ").strip()
        text = _clean_wiki_text(text)
        # DYK items start with "..." or "that" — clean up
        text = re.sub(r"^\.{3}\s*", "", text)
        if len(text.split()) < 10:
            continue
        yield {
            "text":        text,
            "source_url":  url,
            "source_meta": {"type": "wikipedia_dyk"},
        }
        count += 1


def _get_featured_articles(max_items: int = 10) -> Generator[dict, None, None]:
    """Get random featured articles from Wikipedia."""
    data = _wp_get({
        "action":    "query",
        "generator": "random",
        "grnnamespace": 0,
        "grnlimit":  max_items * 2,   # fetch extra since not all will be FA
        "prop":      "revisions|categories",
        "rvprop":    "content",
    })
    pages = data.get("query", {}).get("pages", {})
    count = 0

    for page in pages.values():
        if count >= max_items:
            break
        title = page.get("title", "")
        intro = _get_article_intro(title)
        if not intro or len(intro.split()) < 30:
            continue
        yield {
            "text":        f"{title}\n\n{intro}",
            "source_url":  f"{WP_URL}/{title.replace(' ', '_')}",
            "source_meta": {"title": title, "type": "wikipedia_featured"},
        }
        count += 1
        time.sleep(0.3)


def _get_category_articles(category: str, max_items: int = 10) -> Generator[dict, None, None]:
    """Get articles from a Wikipedia category."""
    data = _wp_get({
        "action":  "query",
        "list":    "categorymembers",
        "cmtitle": f"Category:{category}",
        "cmlimit": max_items,
        "cmtype":  "page",
    })
    members = data.get("query", {}).get("categorymembers", [])

    for member in members:
        title = member.get("title", "")
        if not title:
            continue
        intro = _get_article_intro(title)
        if not intro or len(intro.split()) < 30:
            continue
        yield {
            "text":        f"{title}\n\n{intro}",
            "source_url":  f"{WP_URL}/{title.replace(' ', '_')}",
            "source_meta": {"title": title, "category": category, "type": "wikipedia_category"},
        }
        time.sleep(0.3)


def scrape_wikipedia(
    mode:        str  = "did_you_know",
    categories:  list = None,
    articles:    list = None,
    max_items:   int  = 20,
    language:    str  = "en",
    chunk_words: int  = 150,
) -> Generator[dict, None, None]:

    if mode == "did_you_know":
        yield from _get_did_you_know(max_items)

    elif mode == "featured":
        yield from _get_featured_articles(max_items)

    elif mode == "category":
        for cat in (categories or []):
            yield from _get_category_articles(cat, max_items)

    elif mode == "articles":
        for article in (articles or []):
            intro = _get_article_intro(article)
            if intro and len(intro.split()) >= 30:
                yield {
                    "text":        f"{article}\n\n{intro}",
                    "source_url":  f"{WP_URL}/{article.replace(' ', '_')}",
                    "source_meta": {"title": article, "type": "wikipedia_article"},
                }
            time.sleep(0.3)
