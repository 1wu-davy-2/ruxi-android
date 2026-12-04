from __future__ import annotations

from datetime import timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import get_current_user
from ..errors import api_error
from ..models import UsageEvent, User
from ..schemas import UsageConsumeRequest
from ..security import new_id, utcnow

router = APIRouter(prefix="/usage", tags=["usage"])

QUOTA_PERIOD = timedelta(days=30)


def quota_view(user: User) -> dict:
    return {
        "plan": user.plan,
        "quotaTotal": user.quota_total,
        "quotaUsed": user.quota_used,
        "quotaRemaining": max(0, user.quota_total - user.quota_used),
        "quotaResetAt": user.quota_reset_at.isoformat() + "Z" if user.quota_reset_at else None,
    }


@router.get("/quota")
def quota(user: User = Depends(get_current_user)) -> dict:
    return quota_view(user)


@router.post("/consume")
def consume(
    payload: UsageConsumeRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """每次 AI 聊天请求前调用；idempotencyKey 相同只会扣一次。"""
    if user.status == "BANNED":
        raise api_error(403, "ACCOUNT_BANNED", "账号已被封禁")

    now = utcnow()
    # 同一 key 重试：直接返回当前额度，不重复扣。
    existing = db.scalar(
        select(UsageEvent).where(
            UsageEvent.user_id == user.id,
            UsageEvent.idempotency_key == payload.idempotencyKey,
        )
    )
    if existing is not None:
        return {"ok": True, "idempotent": True, **quota_view(user)}

    # 行锁避免并发请求同时通过额度检查。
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
            idempotency_key=payload.idempotencyKey,
            kind=payload.kind,
            conversation_id=payload.conversationId,
            amount=1,
            created_at=now,
        )
    )
    try:
        db.commit()
    except IntegrityError:
        # 极端并发下唯一键冲突：视为已扣过。
        db.rollback()
        return {"ok": True, "idempotent": True, **quota_view(user)}

    return {"ok": True, "idempotent": False, **quota_view(user)}
