"""
Run: python seed.py
Seeds the database with starter tidbits and an admin user.
"""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))

from app.database import SessionLocal, init_db
from app.models.user import User
from app.models.tidbit import Tidbit
from app.auth import hash_password

SEED_TIDBITS = [
    {"topic": "Home",          "type": "How-To",         "title": "Hang shirts without stretching the collar",        "body": "Fold the shirt in half vertically, then drape it over the hanger bar. The collar never touches the hanger. Works for every knit fabric."},
    {"topic": "Health",        "type": "Habit",          "title": "Drink water before you decide you're hungry",      "body": "The hypothalamus regulates both hunger and thirst. When you feel a sudden urge to snack, drink a full glass first and wait 10 minutes. Most of the time, it passes."},
    {"topic": "Productivity",  "type": "Mindset Shift",  "title": "Two-minute rule for tiny tasks",                   "body": "If completing something takes less than 2 minutes, do it immediately rather than scheduling it. The mental overhead of tracking the task costs more than just doing it."},
    {"topic": "Finance",       "type": "Fact",           "title": "Set your savings to transfer the day after payday","body": "Willpower is finite. Automating savings to move 24 hours after your paycheck lands means you never consciously 'give up' the money — it was never in your spending account."},
    {"topic": "Relationships", "type": "How-To",         "title": "End arguments faster with one question",           "body": "Ask: 'What would make you feel heard right now?' It shifts from debate mode to listening mode instantly. Most conflicts aren't about the surface issue."},
    {"topic": "Food",          "type": "How-To",         "title": "Revive stale bread in 5 minutes",                  "body": "Run the loaf under cold water briefly, then bake at 350°F for 5–8 minutes. The steam from the water rehydrates the crumb. Works on baguettes, sourdough, rolls."},
    {"topic": "Sleep",         "type": "Habit",          "title": "Drop your room 2°F before bed",                    "body": "Core body temperature needs to fall to initiate sleep. Setting your thermostat to 66–68°F about 30 minutes before sleep onset shortens the time it takes to fall asleep by up to 15 minutes."},
    {"topic": "Focus",         "type": "Fact",           "title": "The browser tab that costs you 23 minutes",        "body": "After a single notification interrupts focused work, it takes an average of 23 minutes to fully return to the original task. Closing all non-essential tabs before a work block is the task."},
    {"topic": "Cooking",       "type": "How-To",         "title": "Salt pasta water like you mean it",                "body": "Pasta water should taste like mild sea water — about 1 tablespoon of salt per 4 quarts. Under-salted water is the single most common reason pasta dishes taste flat even with a good sauce."},
    {"topic": "Health",        "type": "Mindset Shift",  "title": "Exercise snacks beat missed gym sessions",         "body": "Three 10-minute walks produce nearly the same cardiovascular benefit as one 30-minute walk. Habit consistency matters more than session length. A short walk you do daily beats a long workout you skip."},
]


def seed():
    init_db()
    db = SessionLocal()

    # Admin user
    if not db.query(User).filter(User.email == "admin@tanchee.com").first():
        admin = User(
            email="admin@tanchee.com",
            hashed_password=hash_password("tanchee2026"),
            is_admin=True,
            plan="deep",
            topics=[],
        )
        db.add(admin)
        print("✓ Admin user created: admin@tanchee.com / tanchee2026")

    # Tidbits
    added = 0
    for t in SEED_TIDBITS:
        exists = db.query(Tidbit).filter(Tidbit.title == t["title"]).first()
        if not exists:
            db.add(Tidbit(**t, status="published"))
            added += 1

    db.commit()
    db.close()
    print(f"✓ {added} tidbits seeded")
    print("Done.")


if __name__ == "__main__":
    seed()
