from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import get_current_user
from ..models import ChangeLog, Conversation, Message, User
from ..schemas import SyncPushRequest
from ..security import utcnow

router = APIRouter(prefix="/sync", tags=["sync"])


def _dt(millis: int | None) -> datetime | None:
    if millis is None:
        return None
    return datetime.fromtimestamp(millis / 1000, tz=timezone.utc).replace(tzinfo=None)


def _log(db: Session, user_id: str, entity_type: str, entity_id: str, op: str, at: datetime) -> None:
    db.add(
        ChangeLog(
            user_id=user_id,
            entity_type=entity_type,
            entity_id=entity_id,
            op=op,
            updated_at=at,
        )
    )


@router.post("/push")
def push(
    payload: SyncPushRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    conversations = 0
    messages = 0

    for item in payload.conversations[:200]:
        row = db.get(Conversation, item.id)
        if row is not None and row.user_id != user.id:
            continue

        updated_at = _dt(item.updatedAt) or utcnow()
        deleted_at = _dt(item.deletedAt)

        if row is None:
            row = Conversation(
                id=item.id,
                user_id=user.id,
                role_card_id=None,
                role_name=(item.roleName or "")[:64] or None,
                scene_card_id=None,
                title=(item.title or "")[:128],
                model=(item.model or "")[:64],
                created_at=_dt(item.createdAt) or updated_at,
                updated_at=updated_at,
                deleted_at=deleted_at,
            )
            db.add(row)
        else:
            row.role_name = (item.roleName or row.role_name or "")[:64] or None
            row.title = (item.title or "")[:128]
            row.model = (item.model or "")[:64]
            row.updated_at = updated_at
            row.deleted_at = deleted_at

        _log(db, user.id, "CONVERSATION", item.id, "DELETE" if deleted_at else "UPSERT", updated_at)
        conversations += 1

    # 会话刚 add 时还在 pending，必须先 flush，否则下面查不到会话、消息会被跳过
    db.flush()

    for item in payload.messages[:1000]:
        conversation = db.get(Conversation, item.conversationId)
        if conversation is None or conversation.user_id != user.id:
            continue

        row = db.get(Message, item.id)
        if row is not None and row.user_id != user.id:
            continue

        updated_at = _dt(item.updatedAt) or utcnow()
        deleted_at = _dt(item.deletedAt)
        role = item.role.upper()
        if role not in ("USER", "ASSISTANT", "SYSTEM"):
            role = "USER"

        if row is None:
            row = Message(
                id=item.id,
                conversation_id=item.conversationId,
                user_id=user.id,
                author_role=role,
                content=item.content,
                content_type="text/plain",
                token_count=0,
                client_created_at=_dt(item.createdAt),
                created_at=_dt(item.createdAt) or updated_at,
                updated_at=updated_at,
                deleted_at=deleted_at,
            )
            db.add(row)
        else:
            row.content = item.content
            row.author_role = role
            row.updated_at = updated_at
            row.deleted_at = deleted_at

        _log(db, user.id, "MESSAGE", item.id, "DELETE" if deleted_at else "UPSERT", updated_at)
        conversation.updated_at = max(conversation.updated_at, updated_at)
        messages += 1

    db.commit()
    cursor = db.scalar(select(func.max(ChangeLog.seq))) or 0
    return {"ok": True, "conversations": conversations, "messages": messages, "cursor": int(cursor)}
