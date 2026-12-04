from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import get_current_user
from ..models import User
from ..quota import QUOTA_PERIOD, consume_quota, quota_view
from ..schemas import UsageConsumeRequest

router = APIRouter(prefix="/usage", tags=["usage"])


@router.get("/quota")
def quota(user: User = Depends(get_current_user)) -> dict:
    return quota_view(user)


@router.post("/consume")
def consume(
    payload: UsageConsumeRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """兼容旧客户端；新客户端由 /llm/chat/completions 内部扣费。"""
    return consume_quota(
        db, user, payload.idempotencyKey, payload.kind, payload.conversationId
    )
