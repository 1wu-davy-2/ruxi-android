from __future__ import annotations

import json
import logging
from typing import Literal
from uuid import uuid4

import httpx
from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..config import settings
from ..crypto import decrypt_secret
from ..db import get_db
from ..deps import get_current_user
from ..errors import api_error
from ..models import User, UserApiKey
from ..quota import consume_quota

router = APIRouter(prefix="/llm", tags=["llm"])
logger = logging.getLogger("ruxi.llm")


class LlmMessage(BaseModel):
    role: Literal["system", "user", "assistant"]
    content: str


class LlmChatRequest(BaseModel):
    model: str = Field(default="", max_length=128)
    messages: list[LlmMessage]
    configId: str | None = Field(default=None, max_length=36)
    temperature: float = Field(default=1.0, ge=0, le=2)
    max_tokens: int = Field(default=800, ge=16, le=8192)
    stream: bool = True
    idempotencyKey: str | None = Field(default=None, min_length=6, max_length=80)
    conversationId: str | None = Field(default=None, max_length=36)


def official_models() -> list[dict]:
    try:
        rows = json.loads(settings.official_models)
    except (TypeError, ValueError):
        logger.warning("OFFICIAL_MODELS is not valid JSON")
        return []
    if not isinstance(rows, list):
        return []
    items = []
    for row in rows:
        if not isinstance(row, dict) or not row.get("model"):
            continue
        items.append(
            {
                "id": str(row.get("id") or row["model"]),
                "label": str(row.get("label") or row["model"]),
                "model": str(row["model"]),
                "contextLength": int(row.get("contextLength") or 0) or None,
                "official": True,
            }
        )
    return items


@router.get("/models")
def list_official_models(_: User = Depends(get_current_user)) -> dict:
    # 没配官方密钥时返回空列表，避免 App 默认选中一个必然失败的模型。
    if not settings.official_llm_base or not settings.official_llm_key:
        return {"items": []}
    return {"items": official_models()}


@router.post("/chat/completions")
async def chat_completions(
    payload: LlmChatRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """统一代理：官方模型用服务端密钥；用户配置用解密后的个人密钥。"""
    if payload.configId:
        row = db.get(UserApiKey, payload.configId)
        if row is None or row.user_id != user.id:
            raise api_error(404, "CONFIG_NOT_FOUND", "模型配置不存在")
        if row.disabled:
            raise api_error(400, "CONFIG_DISABLED", "模型配置已停用")
        base_url = row.base_url
        model = payload.model or row.model
        try:
            api_key = decrypt_secret(row.api_key_cipher)
        except ValueError as exc:
            raise api_error(500, "SECRET_DECRYPT_FAILED", str(exc)) from exc
    else:
        models = official_models()
        if not models:
            raise api_error(503, "OFFICIAL_MODEL_UNAVAILABLE", "服务端尚未配置官方模型")
        requested = payload.model or models[0]["model"]
        match = next(
            (item for item in models if requested in (item["id"], item["model"])),
            None,
        )
        if match is None:
            raise api_error(400, "MODEL_NOT_ALLOWED", "该模型不在官方模型列表中")
        base_url = settings.official_llm_base
        api_key = settings.official_llm_key
        model = match["model"]

    base = base_url.strip().rstrip("/")
    if not base or not api_key:
        raise api_error(503, "OFFICIAL_MODEL_UNAVAILABLE", "服务端尚未配置官方模型")

    # 扣费下沉：官方模型每次代理调用扣 1 次；自有配置不扣。
    quota_headers: dict[str, str] = {}
    if not payload.configId:
        key = payload.idempotencyKey or f"llm-{uuid4().hex}"
        usage = consume_quota(db, user, key, "CHAT", payload.conversationId)
        if usage.get("idempotent"):
            raise api_error(409, "DUPLICATE_REQUEST", "这次请求已经处理过，请重新发起")
        quota_headers = {
            "X-Quota-Plan": str(usage.get("plan", "")),
            "X-Quota-Total": str(usage.get("quotaTotal", 0)),
            "X-Quota-Used": str(usage.get("quotaUsed", 0)),
            "X-Quota-Remaining": str(usage.get("quotaRemaining", 0)),
        }

    client = httpx.AsyncClient(timeout=None)
    request = client.build_request(
        "POST",
        f"{base}/chat/completions",
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "Accept": "text/event-stream",
        },
        json={
            "model": model,
            "messages": [message.model_dump() for message in payload.messages],
            "stream": payload.stream,
            "temperature": payload.temperature,
            "max_tokens": payload.max_tokens,
        },
    )
    if not payload.stream:
        response = await client.post(
            f"{base}/chat/completions",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": model,
                "messages": [message.model_dump() for message in payload.messages],
                "stream": False,
                "temperature": payload.temperature,
                "max_tokens": payload.max_tokens,
            },
        )
        await client.aclose()
        if response.status_code >= 400:
            raise api_error(502, "UPSTREAM_ERROR", response.text[:400] or "模型服务返回错误")
        return JSONResponse(response.json(), headers=quota_headers)

    response = await client.send(request, stream=True)

    if response.status_code >= 400:
        detail = (await response.aread()).decode("utf-8", "ignore")[:400]
        await response.aclose()
        await client.aclose()
        raise api_error(502, "UPSTREAM_ERROR", detail or "模型服务返回错误")

    async def relay():
        try:
            async for chunk in response.aiter_bytes():
                yield chunk
        finally:
            await response.aclose()
            await client.aclose()

    return StreamingResponse(
        relay(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            **quota_headers,
        },
    )
