"""
Feed selection logic.

Priority order:
1. Tidbits from user's preferred topics they haven't seen
2. Weighted toward topics they've marked "done" most (they engage with those)
3. Deprioritize topics they skip frequently
4. Fall back to any unseen published tidbits when preferred topics are exhausted
"""
from collections import Counter
from sqlalchemy.orm import Session
from ..models.tidbit import Tidbit, UserTidbitAction
from ..models.user import User
from ..config import PLAN_LIMITS


def get_feed_for_user(user: User, db: Session) -> list[Tidbit]:
    limits = PLAN_LIMITS.get(user.plan, PLAN_LIMITS["free"])
    daily_limit = limits["daily"]

    # Get all user actions
    actions = db.query(UserTidbitAction).filter(UserTidbitAction.user_id == user.id).all()
    actioned_ids = {a.tidbit_id for a in actions}

    # Score topics: +2 for done, -1 for skipped
    topic_scores: Counter = Counter()
    for action in actions:
        tidbit = db.query(Tidbit).filter(Tidbit.id == action.tidbit_id).first()
        if not tidbit:
            continue
        if action.action == "done":
            topic_scores[tidbit.topic] += 2
        elif action.action == "skipped":
            topic_scores[tidbit.topic] -= 1

    # Base query: published, not yet actioned
    q = db.query(Tidbit).filter(
        Tidbit.status == "published",
        ~Tidbit.id.in_(actioned_ids) if actioned_ids else True,
    )

    candidates = q.all()

    # Filter to preferred topics first, fall back to all
    preferred = user.topics or []
    preferred_candidates = [t for t in candidates if t.topic in preferred] if preferred else candidates
    fallback = [t for t in candidates if t.topic not in preferred] if preferred else []

    def score(t: Tidbit) -> float:
        return topic_scores.get(t.topic, 0)

    preferred_candidates.sort(key=score, reverse=True)
    result = preferred_candidates + fallback

    return result[:daily_limit]
