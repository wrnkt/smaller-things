"""
services/scrapers/books.py

Extracts text chunks from PDF and EPUB files.
Chunks by paragraph — not by page — so context is preserved.

Dependencies (add to requirements.txt):
  pypdf>=3.0.0
  ebooklib>=0.18
  beautifulsoup4>=4.12
"""
import os
import re
import logging
from typing import Generator
from pathlib import Path

logger = logging.getLogger(__name__)


# ── Shared chunking ───────────────────────────────────────────────────────────

def _clean(text: str) -> str:
    """Normalise whitespace, remove page headers/footers."""
    text = re.sub(r"\n{3,}", "\n\n", text)
    text = re.sub(r"[ \t]+", " ", text)
    # Drop lines that look like page numbers or headers (short, no punctuation)
    lines = [l for l in text.splitlines() if not re.match(r"^\s*(\d+|[A-Z ]{3,30})\s*$", l)]
    return "\n".join(lines).strip()


def _paragraphs(text: str, min_words: int = 15) -> list[str]:
    """Split text into paragraphs, discard short ones."""
    paras = re.split(r"\n{2,}", text)
    return [p.strip() for p in paras if len(p.split()) >= min_words]


def _candidate(para: str, source_url: str, meta: dict) -> dict:
    return {"text": para, "source_url": source_url, "source_meta": meta}


# ── PDF ───────────────────────────────────────────────────────────────────────

def scrape_pdf(
    file_path: str,
    title: str = "",
    author: str = "",
    min_words: int = 15,
) -> Generator[dict, None, None]:
    try:
        from pypdf import PdfReader
    except ImportError:
        logger.error("pypdf not installed. Run: pip install pypdf")
        return

    path = Path(file_path)
    if not path.exists():
        logger.error(f"PDF not found: {file_path}")
        return

    title  = title  or path.stem
    author = author or "Unknown"

    try:
        reader = PdfReader(str(path))
        logger.info(f"PDF '{title}': {len(reader.pages)} pages")

        full_text = ""
        for page in reader.pages:
            full_text += (page.extract_text() or "") + "\n\n"

        full_text = _clean(full_text)
        paragraphs = _paragraphs(full_text, min_words)
        logger.info(f"PDF '{title}': {len(paragraphs)} candidate paragraphs")

        for i, para in enumerate(paragraphs):
            yield _candidate(para, f"book://{path.name}", {
                "title":  title,
                "author": author,
                "format": "pdf",
                "chunk":  i,
            })

    except Exception as e:
        logger.error(f"PDF extraction failed for {file_path}: {e}")


# ── EPUB ──────────────────────────────────────────────────────────────────────

def scrape_epub(
    file_path: str,
    title: str = "",
    author: str = "",
    min_words: int = 15,
) -> Generator[dict, None, None]:
    try:
        import ebooklib
        from ebooklib import epub
        from bs4 import BeautifulSoup
    except ImportError:
        logger.error("ebooklib/beautifulsoup4 not installed. Run: pip install ebooklib beautifulsoup4")
        return

    path = Path(file_path)
    if not path.exists():
        logger.error(f"EPUB not found: {file_path}")
        return

    try:
        book = epub.read_epub(str(path))
        title  = title  or book.get_metadata("DC", "title")[0][0]  if book.get_metadata("DC","title")  else path.stem
        author = author or book.get_metadata("DC", "creator")[0][0] if book.get_metadata("DC","creator") else "Unknown"
        logger.info(f"EPUB '{title}' by {author}")

        chunk_index = 0
        for item in book.get_items_of_type(ebooklib.ITEM_DOCUMENT):
            soup = BeautifulSoup(item.get_content(), "html.parser")

            # Remove nav, headers, footers
            for tag in soup(["nav", "header", "footer", "script", "style"]):
                tag.decompose()

            # Extract paragraph by paragraph
            for tag in soup.find_all(["p", "li", "blockquote"]):
                text = tag.get_text(separator=" ").strip()
                words = text.split()
                if len(words) < min_words:
                    continue
                yield _candidate(text, f"book://{path.name}", {
                    "title":  title,
                    "author": author,
                    "format": "epub",
                    "chunk":  chunk_index,
                })
                chunk_index += 1

        logger.info(f"EPUB '{title}': {chunk_index} candidate paragraphs")

    except Exception as e:
        logger.error(f"EPUB extraction failed for {file_path}: {e}")


# ── Dispatcher ────────────────────────────────────────────────────────────────

def scrape_book(file_path: str, title: str = "", author: str = "") -> Generator[dict, None, None]:
    """Route to the right extractor based on file extension."""
    ext = Path(file_path).suffix.lower()
    if ext == ".pdf":
        yield from scrape_pdf(file_path, title, author)
    elif ext == ".epub":
        yield from scrape_epub(file_path, title, author)
    else:
        logger.error(f"Unsupported book format: {ext}")
