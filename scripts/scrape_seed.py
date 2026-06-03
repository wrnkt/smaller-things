"""
scripts/scrape_seed.py

AI-assisted content ingestion pipeline.
Generates batches of tidbits for each topic using Claude,
then writes them as draft tidbits into the database.

Usage:
  cd backend
  python ../scripts/scrape_seed.py --topic Health --count 10
  python ../scripts/scrape_seed.py --all --count 5   # all topics, 5 each
"""
import argparse
import asyncio
import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))

from app.database import SessionLocal, init_db
from app.models.tidbit import Tidbit
from app.services.ai import generate_batch

TOPICS = ["Health", "Home", "Productivity", "Finance", "Relationships", "Food", "Sleep", "Focus", "Cooking"]


async def ingest_topic(topic: str, count: int, db):
    print(f"  Generating {count} tidbits for '{topic}'...")
    tidbits = await generate_batch(topic, count)
    added = 0
    for t in tidbits:
        exists = db.query(Tidbit).filter(Tidbit.title == t["title"]).first()
        if not exists:
            db.add(Tidbit(
                title=t["title"],
                body=t["body"],
                topic=topic,
                type=t.get("type", "How-To"),
                status="draft",
            ))
            added += 1
    db.commit()
    print(f"  ✓ {added} new drafts added for '{topic}'")
    return added


async def main():
    parser = argparse.ArgumentParser(description="AI tidbit ingestion pipeline")
    parser.add_argument("--topic", type=str, help="Single topic to generate for")
    parser.add_argument("--all", action="store_true", help="Generate for all topics")
    parser.add_argument("--count", type=int, default=5, help="Tidbits per topic")
    args = parser.parse_args()

    if not args.topic and not args.all:
        parser.print_help()
        sys.exit(1)

    init_db()
    db = SessionLocal()

    topics = TOPICS if args.all else [args.topic]
    total = 0

    for topic in topics:
        count = await ingest_topic(topic, args.count, db)
        total += count

    db.close()
    print(f"\n✓ Pipeline complete. {total} total new drafts added.")
    print("Review drafts in the admin panel and publish when ready.")


if __name__ == "__main__":
    asyncio.run(main())
