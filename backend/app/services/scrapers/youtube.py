"""
services/scrapers/youtube.py

Pulls transcripts from YouTube videos/channels.
  1. youtube-transcript-api for auto/manual captions (free, no quota)
  2. yt-dlp + whisper-tiny fallback for videos without captions

Dependencies:
  youtube-transcript-api>=0.6.2
  yt-dlp>=2024.1.0
  openai-whisper>=20231117  (optional, for fallback)
"""
import re
import time
import logging
import tempfile
import os
from typing import Generator

logger = logging.getLogger(__name__)

# Chunk transcripts into ~120-word segments for better tidbit extraction
CHUNK_WORDS = 120
CHUNK_OVERLAP = 20


# ── Transcript fetch ──────────────────────────────────────────────────────────

def _fetch_transcript(video_id: str, language: str = "en") -> list[dict] | None:
    """Returns list of {text, start, duration} or None if unavailable."""
    try:
        from youtube_transcript_api import YouTubeTranscriptApi, TranscriptsDisabled, NoTranscriptFound
        transcript = YouTubeTranscriptApi.get_transcript(video_id, languages=[language, "en"])
        return transcript
    except Exception as e:
        logger.warning(f"Transcript API failed for {video_id}: {e}")
        return None


def _whisper_fallback(video_id: str) -> str | None:
    """Download audio with yt-dlp, transcribe with Whisper tiny."""
    try:
        import yt_dlp
        import whisper
    except ImportError:
        logger.warning("yt-dlp or whisper not installed — skipping fallback")
        return None

    url = f"https://www.youtube.com/watch?v={video_id}"
    with tempfile.TemporaryDirectory() as tmpdir:
        audio_path = os.path.join(tmpdir, "audio.mp3")
        ydl_opts = {
            "format": "bestaudio/best",
            "outtmpl": audio_path.replace(".mp3", ""),
            "postprocessors": [{"key": "FFmpegExtractAudio", "preferredcodec": "mp3"}],
            "quiet": True,
        }
        try:
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                ydl.download([url])
            model = whisper.load_model("tiny")
            result = model.transcribe(audio_path)
            return result.get("text", "")
        except Exception as e:
            logger.error(f"Whisper fallback failed for {video_id}: {e}")
            return None


# ── Chunking ──────────────────────────────────────────────────────────────────

def _chunk_text(text: str, chunk_words: int = CHUNK_WORDS, overlap: int = CHUNK_OVERLAP) -> list[str]:
    words = text.split()
    chunks = []
    i = 0
    while i < len(words):
        chunk = " ".join(words[i : i + chunk_words])
        if chunk.strip():
            chunks.append(chunk.strip())
        i += chunk_words - overlap
    return chunks


def _transcript_to_text(transcript: list[dict]) -> str:
    return " ".join(t["text"] for t in transcript)


# ── Video ID helpers ──────────────────────────────────────────────────────────

def _extract_video_id(url_or_id: str) -> str:
    patterns = [
        r"(?:v=|youtu\.be/|embed/)([A-Za-z0-9_-]{11})",
        r"^([A-Za-z0-9_-]{11})$",
    ]
    for pat in patterns:
        m = re.search(pat, url_or_id)
        if m:
            return m.group(1)
    return url_or_id


def _channel_video_ids(channel_id: str, max_videos: int = 10) -> list[str]:
    """
    Get recent video IDs from a channel using yt-dlp (no API key needed).
    Falls back to empty list if yt-dlp unavailable.
    """
    try:
        import yt_dlp
    except ImportError:
        logger.warning("yt-dlp not installed — cannot list channel videos")
        return []

    url = f"https://www.youtube.com/channel/{channel_id}/videos"
    ydl_opts = {
        "extract_flat": True,
        "quiet": True,
        "playlistend": max_videos,
    }
    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=False)
            entries = info.get("entries", []) or []
            return [e["id"] for e in entries if e.get("id")]
    except Exception as e:
        logger.error(f"Channel video list failed for {channel_id}: {e}")
        return []


# ── Main scraper ──────────────────────────────────────────────────────────────

def scrape_youtube_video(
    video_id_or_url: str,
    channel_name: str = "",
    language: str = "en",
) -> Generator[dict, None, None]:
    video_id = _extract_video_id(video_id_or_url)
    url = f"https://www.youtube.com/watch?v={video_id}"

    transcript_data = _fetch_transcript(video_id, language)

    if transcript_data:
        full_text = _transcript_to_text(transcript_data)
        method = "transcript_api"
    else:
        logger.info(f"No transcript for {video_id}, trying Whisper fallback...")
        full_text = _whisper_fallback(video_id)
        method = "whisper"

    if not full_text:
        logger.warning(f"No text extracted for {video_id}")
        return

    chunks = _chunk_text(full_text)
    logger.info(f"YouTube {video_id}: {len(chunks)} chunks (method={method})")

    for i, chunk in enumerate(chunks):
        yield {
            "text": chunk,
            "source_url": url,
            "source_meta": {
                "video_id":    video_id,
                "channel":     channel_name,
                "chunk":       i,
                "total_chunks":len(chunks),
                "method":      method,
            },
        }

    time.sleep(1)  # polite delay


def scrape_youtube_channel(
    channel_id: str,
    channel_name: str = "",
    max_videos: int = 5,
    language: str = "en",
) -> Generator[dict, None, None]:
    video_ids = _channel_video_ids(channel_id, max_videos)
    logger.info(f"Channel {channel_name or channel_id}: {len(video_ids)} videos")
    for vid in video_ids:
        yield from scrape_youtube_video(vid, channel_name=channel_name, language=language)
        time.sleep(2)
