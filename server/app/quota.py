from __future__ import annotations

from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .errors import api_error
from .models import UsageEvent, User
from .security import new_id, utcnow

QUOTA_PERIOD = timedelta(days=30)


def quota_view(user: User) -> dict:
    return {
        "plan": user.plan,
        "quotaTotal": user.quota_total,
        "quotaUsed": user.quota_used,
        "quotaRemaining": max(0, user.quota_total - user.quota_used),
        "quotaResetAt": user.quota_reset_at.isoformat() + "Z" if user.quota_reset_at else None,
    }


def consume_quota(
    db: Session,
    user: User,
    idempotency_key: str,
    kind: str = "CHAT",
    conversation_id: str | None = None,
) -> dict:
    """扣 1 次额度。同一 idempotencyKey 返回 idempotent=True，不重复扣。"""
    if user.status == "BANNED":
        raise api_error(403, "ACCOUNT_BANNED", "账号已被封禁")

    now = utcnow()
    existing = db.scalar(
        select(UsageEvent).where(
            UsageEvent.user_id == user.id,
            UsageEvent.idempotency_key == idempotency_key,
        )
    )
    if existing is not None:
        return {"ok": True, "idempotent": True, **quota_view(user)}

    locked = db.scalar(select(User).where(User.id == user.id).with_for_update())
    if locked is None:
        raise api_error(401, "USER_NOT_FOUND", "账号不存在")

    if locked.quota_reset_at is None or locked.quota_reset_at <= now:
        locked.quota_used = 0
        locked.quota_reset_at = now + QUOTA_PERIOD

    if locked.quota_used >= locked.quota_total:
        raise api_error(
            402,
            "QUOTA_EXHAUSTED",
            f"本月聊天次数已用完（{locked.quota_total} 次），下个周期自动恢复",
        )

    locked.quota_used += 1
    db.add(
        UsageEvent(
            id=new_id(),
            user_id=locked.id,
            idempotency_key=idempotency_key,
            kind=kind,
            conversation_id=conversation_id,
            amount=1,
            created_at=now,
        )
    )
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        return {"ok": True, "idempotent": True, **quota_view(user)}

    return {"ok": True, "idempotent": False, **quota_view(locked)}
