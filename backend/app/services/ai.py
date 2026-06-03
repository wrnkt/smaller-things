import json
import anthropic
from ..config import settings

client = anthropic.Anthropic(api_key=settings.ANTHROPIC_API_KEY)


async def generate_tidbit(topic: str, tidbit_type: str) -> dict:
    """
    Use Claude to generate a single tidbit draft.
    Returns {"title": str, "body": str}
    """
    prompt = f"""Generate a single actionable "tidbit" for the topic: "{topic}". Type: "{tidbit_type}".

A tidbit is a small, specific, immediately useful piece of knowledge that fits in 1-2 mobile phone screens (max ~60 words for the body).

Rules:
- Be concrete and specific, not vague
- The person should be able to implement it today
- No fluff, no preamble
- Body is 2-4 sentences maximum

Respond ONLY with valid JSON, no markdown fences, no preamble:
{{"title": "short punchy title under 10 words", "body": "concrete actionable explanation, 2-4 sentences"}}"""

    message = client.messages.create(
        model="claude-sonnet-4-20250514",
        max_tokens=300,
        messages=[{"role": "user", "content": prompt}],
    )

    raw = message.content[0].text.strip()
    return json.loads(raw)


async def generate_batch(topic: str, count: int = 5) -> list[dict]:
    """Generate multiple tidbits for a topic in one call."""
    prompt = f"""Generate {count} distinct actionable tidbits for the topic: "{topic}".

Each tidbit must have a different type from: How-To, Habit, Mindset Shift, Fact.
Each body is 2-4 sentences, specific and immediately actionable.

Respond ONLY with a JSON array, no markdown, no preamble:
[
  {{"title": "...", "body": "...", "type": "How-To"}},
  ...
]"""

    message = client.messages.create(
        model="claude-sonnet-4-20250514",
        max_tokens=1500,
        messages=[{"role": "user", "content": prompt}],
    )

    raw = message.content[0].text.strip()
    return json.loads(raw)
