from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..crypto import encrypt_secret
from ..db import get_db
from ..deps import get_current_user
from ..errors import api_error
from ..models import User, UserApiKey
from ..schemas import ApiKeyUpsert
from ..security import new_id, utcnow

router = APIRouter(prefix="/keys", tags=["keys"])


def public_key(row: UserApiKey) -> dict:
    return {
        "id": row.id,
        "provider": row.provider,
        "baseUrl": row.base_url,
        "model": row.model,
        "contextLength": row.context_length,
        "keyHint": row.key_hint,
        "disabled": bool(row.disabled),
        "active": bool(row.is_active),
        "updatedAt": row.updated_at.isoformat() + "Z",
    }


@router.put("")
def upsert_key(
    payload: ApiKeyUpsert,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    base_url = payload.baseUrl.strip().rstrip("/")
    if not base_url.startswith(("http://", "https://")):
        raise api_error(400, "BASE_URL_INVALID", "Base URL 必须以 http:// 或 https:// 开头")

    provider = (payload.provider or "openai-compatible").strip()[:32]
    now = utcnow()
    row = db.scalar(
        select(UserApiKey).where(
            UserApiKey.user_id == user.id,
            UserApiKey.provider == provider,
        )
    )
    cipher = encrypt_secret(payload.apiKey.strip())
    hint = payload.apiKey.strip()[-4:]

    if row is None:
        row = UserApiKey(
            id=new_id(),
            user_id=user.id,
            provider=provider,
            base_url=base_url,
            model=payload.model.strip(),
            context_length=payload.contextLength,
            api_key_cipher=cipher,
            key_hint=hint,
            disabled=0,
            is_active=0,
            created_at=now,
            updated_at=now,
        )
        db.add(row)
    else:
        row.base_url = base_url
        row.model = payload.model.strip()
        row.context_length = payload.contextLength
        row.api_key_cipher = cipher
        row.key_hint = hint
        row.disabled = 0
        row.updated_at = now

    db.flush()
    if payload.active:
        db.query(UserApiKey).filter(UserApiKey.user_id == user.id).update(
            {UserApiKey.is_active: 0}
        )
        row.is_active = 1
        user.active_model_id = row.id
    elif not db.scalar(
        select(UserApiKey.id).where(
            UserApiKey.user_id == user.id, UserApiKey.is_active == 1
        )
    ):
        row.is_active = 1
        user.active_model_id = row.id

    db.commit()
    return {"key": public_key(row)}


@router.post("/{key_id}/activate")
def activate_key(
    key_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    row = db.get(UserApiKey, key_id)
    if row is None or row.user_id != user.id:
        raise api_error(404, "KEY_NOT_FOUND", "配置不存在")
    if row.disabled:
        raise api_error(400, "KEY_DISABLED", "该配置已停用")
    db.query(UserApiKey).filter(UserApiKey.user_id == user.id).update(
        {UserApiKey.is_active: 0}
    )
    row.is_active = 1
    user.active_model_id = row.id
    db.commit()
    return {"key": public_key(row)}


@router.get("")
def list_keys(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    rows = db.scalars(
        select(UserApiKey).where(UserApiKey.user_id == user.id).order_by(UserApiKey.updated_at.desc())
    ).all()
    return {"items": [public_key(row) for row in rows]}


@router.delete("/{key_id}")
def delete_key(
    key_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    row = db.get(UserApiKey, key_id)
    if row is None or row.user_id != user.id:
        raise api_error(404, "KEY_NOT_FOUND", "密钥不存在")
    db.delete(row)
    db.commit()
    return {"ok": True}
