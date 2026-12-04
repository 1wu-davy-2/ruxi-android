from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import settings
from ..config import settings
from ..db import get_db
from ..deps import get_current_user
from ..errors import api_error
from ..models import User, UserApiKey
from ..schemas import ModelPreferenceUpsert
from .llm import official_models

router = APIRouter(prefix="/model-preference", tags=["model-preference"])


@router.get("")
def get_preference(user: User = Depends(get_current_user)) -> dict:
    return {"activeModelId": user.active_model_id or ""}


@router.put("")
def set_preference(
    payload: ModelPreferenceUpsert,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    value = payload.activeModelId.strip()

    if not value:
        db.query(UserApiKey).filter(UserApiKey.user_id == user.id).update(
            {UserApiKey.is_active: 0}
        )
        user.active_model_id = ""
        db.commit()
        return {"activeModelId": ""}

    if value.startswith("official:"):
        if not settings.official_llm_base or not settings.official_llm_key:
            raise api_error(503, "OFFICIAL_MODEL_UNAVAILABLE", "服务端尚未配置官方模型")
        model_id = value.split(":", 1)[1]
        allowed = {item["id"] for item in official_models()}
        if model_id not in allowed:
            raise api_error(400, "MODEL_NOT_ALLOWED", "该官方模型不存在或未启用")
        db.query(UserApiKey).filter(UserApiKey.user_id == user.id).update(
            {UserApiKey.is_active: 0}
        )
    else:
        row = db.get(UserApiKey, value)
        if row is None or row.user_id != user.id:
            raise api_error(404, "CONFIG_NOT_FOUND", "模型配置不存在")
        if row.disabled:
            raise api_error(400, "CONFIG_DISABLED", "模型配置已停用")
        db.query(UserApiKey).filter(UserApiKey.user_id == user.id).update(
            {UserApiKey.is_active: 0}
        )
        row.is_active = 1

    user.active_model_id = value
    db.commit()
    return {"activeModelId": value}
