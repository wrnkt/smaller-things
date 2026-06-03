"""
services/scrapers/podcast.py

Podcast scraper — two modes:
  1. Show notes only (free, fast): parse podcast RSS, extract episode descriptions
  2. Full transcription (slow, uses Whisper): download audio, transcribe with Whisper tiny

Show notes are often underrated as a source — good podcasts write detailed notes
that are already chunked into actionable points.

Config shape:
  {
    "rss_url": "https://feeds.simplecast.com/...",
    "max_episodes": 5,
    "mode": "show_notes",          # "show_notes" | "transcribe" | "both"
    "min_notes_words": 100,
    "whisper_model": "tiny"        # tiny|base|small (only for transcribe mode)
  }

Suggested sources:
  - Huberman Lab:     https://feeds.megaphone.fm/hubermanlab
  - Lex Fridman:      https://lexfridman.com/feed/podcast/
  - Tim Ferriss:      https://rss.art19.com/tim-ferriss-show
  - Hidden Brain:     https://feeds.npr.org/510308/podcast.xml
  - Freakonomics:     https://feeds.simplecast.com/Y8lFbOT4
  - How I Built This: https://feeds.npr.org/510313/podcast.xml

Dependencies:
  feedparser>=6.0.11
  yt-dlp>=2024.1.0          (transcribe mode)
  openai-whisper>=20231117   (transcribe mode)
"""
import os
import re
import time
import logging
import tempfile
from typing import Generator

import httpx

logger = logging.getLogger(__name__)


def _strip_html(text: str) -> str:
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def _get_episodes(rss_url: str, max_episodes: int) -> list[dict]:
    try:
        import feedparser
    except ImportError:
        logger.error("feedparser not installed")
        return []

    try:
        resp = httpx.get(rss_url, timeout=20, follow_redirects=True,
                         headers={"User-Agent": "smaller-things-bot/1.0"})
        resp.raise_for_status()
        feed    = feedparser.parse(resp.text)
        entries = feed.entries[:max_episodes]
        episodes = []
        for e in entries:
            # Get audio URL from enclosures
            audio_url = None
            for enc in getattr(e, "enclosures", []):
                if "audio" in enc.get("type", ""):
                    audio_url = enc.get("href") or enc.get("url")
                    break

            summary = _strip_html(getattr(e, "summary", "") or "")
            content = ""
            if hasattr(e, "content") and e.content:
                content = _strip_html(e.content[0].get("value", ""))

            episodes.append({
                "title":     getattr(e, "title", ""),
                "link":      getattr(e, "link",  rss_url),
                "audio_url": audio_url,
                "notes":     content or summary,
            })
        return episodes
    except Exception as ex:
        logger.error(f"Podcast RSS fetch failed: {ex}")
        return []


def _transcribe_audio(audio_url: str, whisper_model: str = "tiny") -> str | None:
    try:
        import yt_dlp
        import whisper
    except ImportError:
        logger.error("yt-dlp or openai-whisper not installed")
        return None

    with tempfile.TemporaryDirectory() as tmpdir:
        out_path = os.path.join(tmpdir, "episode")
        ydl_opts = {
            "format":         "bestaudio/best",
            "outtmpl":        out_path,
            "postprocessors": [{"key": "FFmpegExtractAudio", "preferredcodec": "mp3"}],
            "quiet":          True,
        }
        try:
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                ydl.download([audio_url])
        except Exception as e:
            logger.warning(f"Audio download failed: {e}")
            return None

        mp3 = out_path + ".mp3"
        if not os.path.exists(mp3):
            return None

        try:
            model  = whisper.load_model(whisper_model)
            result = model.transcribe(mp3, fp16=False)
            return (result.get("text") or "").strip()
        except Exception as e:
            logger.error(f"Whisper failed: {e}")
            return None


def scrape_podcast(
    rss_url:         str,
    max_episodes:    int  = 5,
    mode:            str  = "show_notes",   # show_notes | transcribe | both
    min_notes_words: int  = 100,
    whisper_model:   str  = "tiny",
) -> Generator[dict, None, None]:

    episodes = _get_episodes(rss_url, max_episodes)
    logger.info(f"Podcast {rss_url}: {len(episodes)} episodes")

    for ep in episodes:
        base_meta = {"title": ep["title"], "podcast_url": rss_url, "episode_url": ep["link"]}

        # ── Show notes ────────────────────────────────────────────────────────
        if mode in ("show_notes", "both"):
            notes = ep["notes"]
            if notes and len(notes.split()) >= min_notes_words:
                # Chunk long notes into ~200-word pieces
                words   = notes.split()
                chunk_size = 200
                for i in range(0, len(words), chunk_size):
                    chunk = " ".join(words[i : i + chunk_size])
                    yield {
                        "text":        f"{ep['title']}\n\n{chunk}",
                        "source_url":  ep["link"],
                        "source_meta": {**base_meta, "type": "show_notes", "chunk": i // chunk_size},
                    }

        # ── Audio transcription ───────────────────────────────────────────────
        if mode in ("transcribe", "both") and ep.get("audio_url"):
            logger.info(f"  Transcribing: {ep['title']}")
            transcript = _transcribe_audio(ep["audio_url"], whisper_model)
            if transcript:
                # Chunk transcript into ~150-word segments
                words = transcript.split()
                for i in range(0, len(words), 150):
                    chunk = " ".join(words[i : i + 150])
                    yield {
                        "text":        chunk,
                        "source_url":  ep["link"],
                        "source_meta": {**base_meta, "type": "transcript", "chunk": i // 150},
                    }
            time.sleep(2)

        time.sleep(1)
