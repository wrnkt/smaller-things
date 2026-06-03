"""
services/filter.py

Cheap local heuristics to drop bad candidates before spending tokens on Claude.
Runs entirely in-process, zero cost.
"""
import re
import hashlib
from typing import Optional

# ── Blocklist patterns ────────────────────────────────────────────────────────

BLOCKLIST_PATTERNS = [
    r"link in bio",
    r"smash (that )?like",
    r"subscribe (to|for)",
    r"use code \w+ for",
    r"affiliate",
    r"sponsored",
    r"buy now",
    r"limited time offer",
    r"\b(dm|DM) me\b",
    r"follow (me|us) (on|for)",
    r"\d+% off",
    r"click (the )?link",
    r"check out my",
    r"comment (below|down)",
    r"turn on notifications",
]

_COMPILED = [re.compile(p, re.IGNORECASE) for p in BLOCKLIST_PATTERNS]

# ── Word count helpers ────────────────────────────────────────────────────────

def word_count(text: str) -> int:
    return len(text.split())


def is_length_ok(text: str, min_words: int = 20, max_words: int = 600) -> bool:
    wc = word_count(text)
    return min_words <= wc <= max_words


# ── Blocklist ─────────────────────────────────────────────────────────────────

def passes_blocklist(text: str) -> bool:
    for pat in _COMPILED:
        if pat.search(text):
            return False
    return True


# ── Content hash (for dedup) ─────────────────────────────────────────────────

def content_hash(text: str) -> str:
    """Stable hash of the first 200 normalised chars — fast dedup."""
    normalised = re.sub(r"\s+", " ", text.lower().strip())[:200]
    return hashlib.sha256(normalised.encode()).hexdigest()[:16]


# ── Tidbit-shape score ────────────────────────────────────────────────────────

def tidbit_score(text: str) -> float:
    """
    Heuristic 0–1 score for how 'tidbit-shaped' a chunk is.
    Higher = more likely to become a good tidbit.
    """
    score = 0.5
    wc = word_count(text)

    # Sweet spot: 30–120 words
    if 30 <= wc <= 120:
        score += 0.2
    elif wc > 200:
        score -= 0.15

    # Actionable language
    action_words = ["you can", "you should", "try ", "instead of", "next time",
                    "the best way", "works by", "tip:", "trick:", "always ", "never "]
    hits = sum(1 for w in action_words if w.lower() in text.lower())
    score += min(hits * 0.05, 0.2)

    # Starts with an imperative or interesting hook
    first_word = text.strip().split()[0].lower().rstrip(".,:")
    imperatives = {"use", "try", "add", "put", "keep", "set", "hold", "make",
                   "avoid", "stop", "start", "never", "always", "when", "if"}
    if first_word in imperatives:
        score += 0.1

    return min(max(score, 0.0), 1.0)


# ── Main filter function ──────────────────────────────────────────────────────

def filter_candidate(
    text: str,
    known_hashes: set,
    min_words: int = 20,
    max_words: int = 600,
    min_score: float = 0.4,
) -> tuple[bool, Optional[str], float]:
    """
    Returns (passes: bool, reason: str|None, score: float).
    reason is set when passes=False.
    """
    text = text.strip()

    if not text:
        return False, "empty", 0.0

    if not is_length_ok(text, min_words, max_words):
        return False, f"length ({word_count(text)} words)", 0.0

    if not passes_blocklist(text):
        return False, "blocklist", 0.0

    h = content_hash(text)
    if h in known_hashes:
        return False, "duplicate", 0.0

    score = tidbit_score(text)
    if score < min_score:
        return False, f"low score ({score:.2f})", score

    return True, None, score
