"""
services/scrapers/instagram.py

Instagram Reels scraper via yt-dlp + Whisper transcription.
No API key needed. yt-dlp handles auth cookies if needed for private content.

Config shape:
  {
    "urls": ["https://www.instagram.com/reel/xxx/", ...],   # individual reels
    "profile": "hubermanlab",                                 # scrape recent reels from profile
    "max_reels": 5,
    "use_cookies": false,         # set true + supply cookies_file if account-gated
    "cookies_file": ""            # path to Netscape cookies.txt exported from browser
  }

NOTE: Instagram ToS prohibits scraping. Use only for content you own or have
permission to use. Keep volume low and add delays between requests.

Dependencies:
  yt-dlp>=2024.1.0
  openai-whisper>=20231117
  ffmpeg (system package)
"""
import os
import time
import logging
import tempfile
from typing import Generator

logger = logging.getLogger(__name__)

WHISPER_MODEL = "tiny"  # tiny|base|small — tiny is ~39MB, fast, good enough for clear speech


def _transcribe(audio_path: str) -> str | None:
    try:
        import whisper
        model = whisper.load_model(WHISPER_MODEL)
        result = model.transcribe(audio_path, fp16=False)
        return (result.get("text") or "").strip()
    except ImportError:
        logger.error("openai-whisper not installed. Run: pip install openai-whisper")
        return None
    except Exception as e:
        logger.error(f"Whisper transcription failed: {e}")
        return None


def _download_and_transcribe(url: str, cookies_file: str = "") -> str | None:
    try:
        import yt_dlp
    except ImportError:
        logger.error("yt-dlp not installed. Run: pip install yt-dlp")
        return None

    with tempfile.TemporaryDirectory() as tmpdir:
        audio_path = os.path.join(tmpdir, "reel")

        ydl_opts = {
            "format":        "bestaudio/best",
            "outtmpl":       audio_path,
            "postprocessors": [{
                "key":              "FFmpegExtractAudio",
                "preferredcodec":   "mp3",
                "preferredquality": "96",
            }],
            "quiet":    True,
            "no_warnings": True,
        }
        if cookies_file and os.path.exists(cookies_file):
            ydl_opts["cookiefile"] = cookies_file

        try:
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                info = ydl.extract_info(url, download=True)
                title       = info.get("title", "")
                description = info.get("description", "")
                uploader    = info.get("uploader", "")
        except Exception as e:
            logger.warning(f"yt-dlp failed for {url}: {e}")
            return None, {}, None

        mp3_path = audio_path + ".mp3"
        if not os.path.exists(mp3_path):
            logger.warning(f"Audio file not found after download: {mp3_path}")
            return None, {}, None

        transcript = _transcribe(mp3_path)
        meta = {"title": title, "description": description, "uploader": uploader, "url": url}
        return transcript, meta


def scrape_instagram_urls(
    urls: list[str],
    cookies_file: str = "",
) -> Generator[dict, None, None]:
    """Scrape individual Reel URLs."""
    for url in urls:
        logger.info(f"Instagram: processing {url}")
        result = _download_and_transcribe(url, cookies_file)
        if not result or not result[0]:
            continue
        transcript, meta = result

        # Also include description as a separate candidate — often contains the
        # written version of the tip (more tidbit-shaped than raw transcript)
        if meta.get("description") and len(meta["description"].split()) > 15:
            yield {
                "text":        meta["description"],
                "source_url":  url,
                "source_meta": {**meta, "type": "description"},
            }

        if transcript:
            yield {
                "text":        transcript,
                "source_url":  url,
                "source_meta": {**meta, "type": "transcript"},
            }

        time.sleep(3)  # respectful delay


def scrape_instagram_profile(
    profile: str,
    max_reels: int = 5,
    cookies_file: str = "",
) -> Generator[dict, None, None]:
    """Scrape recent reels from a profile page."""
    try:
        import yt_dlp
    except ImportError:
        logger.error("yt-dlp not installed")
        return

    profile_url = f"https://www.instagram.com/{profile.lstrip('@')}/reels/"
    ydl_opts = {
        "extract_flat": True,
        "quiet":        True,
        "playlistend":  max_reels,
    }
    if cookies_file and os.path.exists(cookies_file):
        ydl_opts["cookiefile"] = cookies_file

    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info    = ydl.extract_info(profile_url, download=False)
            entries = info.get("entries", []) or []
            urls    = [e.get("url") or e.get("webpage_url") for e in entries if e]
            urls    = [u for u in urls if u]
    except Exception as e:
        logger.error(f"Profile reel listing failed for @{profile}: {e}")
        return

    logger.info(f"Instagram @{profile}: found {len(urls)} reels")
    yield from scrape_instagram_urls(urls, cookies_file)


def scrape_instagram(config: dict) -> Generator[dict, None, None]:
    """Dispatcher — called by pipeline."""
    cookies_file = config.get("cookies_file", "")

    if config.get("urls"):
        yield from scrape_instagram_urls(config["urls"], cookies_file)

    if config.get("profile"):
        yield from scrape_instagram_profile(
            profile    = config["profile"],
            max_reels  = config.get("max_reels", 5),
            cookies_file = cookies_file,
        )
