from __future__ import annotations

from datetime import timedelta

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..deps import client_ip, get_current_admin
from ..errors import api_error
from ..models import Admin, AdminAuditLog, Conversation, Message, RefreshToken, User, UserApiKey
from ..crypto import encrypt_secret
from ..schemas import AdminKeyCreate, AdminLoginRequest, BanRequest, QuotaUpdateRequest
from ..security import create_long_lived_token, new_id, utcnow, verify_password

router = APIRouter(prefix="/admin", tags=["admin"])


def _audit(
    db: Session,
    admin: Admin,
    action: str,
    target_type: str | None,
    target_id: str | None,
    detail: dict | None,
    ip: str | None,
) -> None:
    db.add(
        AdminAuditLog(
            admin_id=admin.id,
            action=action,
            target_type=target_type,
            target_id=target_id,
            detail=detail,
            request_ip=ip,
            created_at=utcnow(),
        )
    )


def _public_user(user: User) -> dict:
    return {
        "id": user.id,
        "username": user.username,
        "email": user.email,
        "phone": user.phone,
        "gender": user.gender,
        "birthDate": user.birth_date.isoformat() if user.birth_date else "",
        "status": user.status,
        "mustSetPassword": user.password_hash is None,
        "plan": user.plan,
        "quotaTotal": user.quota_total,
        "quotaUsed": user.quota_used,
        "quotaRemaining": max(0, user.quota_total - user.quota_used),
        "banReason": user.ban_reason,
        "createdAt": user.created_at.isoformat() + "Z",
    }


@router.post("/login")
def admin_login(
    payload: AdminLoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> dict:
    admin = db.scalar(select(Admin).where(Admin.username == payload.username.strip()))
    if admin is None or not verify_password(payload.password, admin.password_hash):
        raise api_error(401, "ADMIN_LOGIN_FAILED", "用户名或密码不正确")
    if admin.status != "ACTIVE":
        raise api_error(403, "ADMIN_DISABLED", "管理员账号已被停用")

    admin.last_login_at = utcnow()
    _audit(db, admin, "ADMIN_LOGIN", "ADMIN", admin.id, {"username": admin.username}, client_ip(request))
    db.commit()

    # 管理端用长期令牌：浏览器记住登录后，30 天内无需重新输入密码。
    token = create_long_lived_token(
        admin.id,
        "admin",
        settings.admin_token_ttl_days,
        {"role": admin.role},
    )
    return {
        "accessToken": token,
        "admin": {
            "id": admin.id,
            "username": admin.username,
            "role": admin.role,
            "mustChangePassword": bool(admin.must_change_password),
        },
    }


@router.post("/logout")
def admin_logout(response: Response) -> dict:
    response.delete_cookie("ruxi_admin_refresh", path="/api/admin")
    return {"ok": True}


@router.get("/users")
def list_users(
    q: str = "",
    limit: int = 50,
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> dict:
    limit = max(1, min(limit, 100))
    stmt = select(User).order_by(User.created_at.desc()).limit(limit)
    keyword = q.strip()
    if keyword:
        like = f"%{keyword}%"
        stmt = (
            select(User)
            .where(or_(User.username.like(like), User.email.like(like), User.phone.like(like)))
            .order_by(User.created_at.desc())
            .limit(limit)
        )
    users = db.scalars(stmt).all()
    return {"items": [_public_user(user) for user in users]}


@router.post("/users/{user_id}/ban")
def ban_user(
    user_id: str,
    payload: BanRequest,
    request: Request,
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> dict:
    user = db.get(User, user_id)
    if user is None:
        raise api_error(404, "USER_NOT_FOUND", "用户不存在")
    if user.status == "BANNED":
        raise api_error(409, "ALREADY_BANNED", "该用户已被封禁")

    now = utcnow()
    user.status = "BANNED"
    user.ban_reason = payload.reason.strip()
    user.banned_at = now
    user.banned_by = admin.id
    user.updated_at = now

    tokens = db.scalars(
        select(RefreshToken).where(
            RefreshToken.user_id == user.id,
            RefreshToken.revoked_at.is_(None),
        )
    ).all()
    for token in tokens:
        token.revoked_at = now

    _audit(
        db,
        admin,
        "USER_BAN",
        "USER",
        user.id,
        {"reason": user.ban_reason, "revokedTokens": len(tokens)},
        client_ip(request),
    )
    db.commit()
    return {"ok": True}


@router.post("/users/{user_id}/unban")
def unban_user(
    user_id: str,
    request: Request,
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> dict:
    user = db.get(User, user_id)
    if user is None:
        raise api_error(404, "USER_NOT_FOUND", "用户不存在")
    if user.status != "BANNED":
        raise api_error(409, "NOT_BANNED", "该用户未被封禁")

    user.status = "ACTIVE"
    user.ban_reason = None
    user.banned_at = None
    user.banned_by = None
    user.updated_at = utcnow()

    _audit(db, admin, "USER_UNBAN", "USER", user.id, None, client_ip(request))
    db.commit()
    return {"ok": True}


@router.post("/users/{user_id}/quota")
def update_user_quota(
    user_id: str,
    payload: QuotaUpdateRequest,
    request: Request,
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> dict:
    user = db.get(User, user_id)
    if user is None:
        raise api_error(404, "USER_NOT_FOUND", "用户不存在")

    old_plan, old_total = user.plan, user.quota_total
    user.plan = payload.plan
    user.quota_total = payload.quotaTotal
    user.updated_at = utcnow()

    _audit(
        db,
        admin,
        "USER_QUOTA_UPDATE",
        "USER",
        user.id,
        {
            "from": {"plan": old_plan, "quotaTotal": old_total},
            "to": {"plan": user.plan, "quotaTotal": user.quota_total},
        },
        client_ip(request),
    )
    db.commit()
    return {
        "ok": True,
        "plan": user.plan,
        "quotaTotal": user.quota_total,
        "quotaUsed": user.quota_used,
        "quotaRemaining": max(0, user.quota_total - user.quota_used),
    }


@router.get("/audit")
def audit_logs(    limit: int = 50,
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> dict:
    limit = max(1, min(limit, 200))
    rows = db.scalars(
        select(AdminAuditLog).order_by(AdminAuditLog.id.desc()).limit(limit)
    ).all()
    return {
        "items": [
            {
                "id": row.id,
                "action": row.action,
                "targetType": row.target_type,
                "targetId": row.target_id,
                "detail": row.detail,
                "createdAt": row.created_at.isoformat() + "Z",
            }
            for row in rows
        ]
    }


def _user_map(db: Session, user_ids: set[str]) -> dict[str, User]:
    if not user_ids:
        return {}
    rows = db.scalars(select(User).where(User.id.in_(user_ids))).all()
    return {row.id: row for row in rows}


@router.get("/conversations")
def list_conversations(
    user_id: str = "",
    limit: int = 50,
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> dict:
    limit = max(1, min(limit, 200))
    stmt = (
        select(Conversation)
        .where(Conversation.deleted_at.is_(None))
        .order_by(Conversation.updated_at.desc())
        .limit(limit)
    )
    if user_id.strip():
        stmt = stmt.where(Conversation.user_id == user_id.strip())
    rows = db.scalars(stmt).all()
    users = _user_map(db, {row.user_id for row in rows})
    return {
        "items": [
            {
                "id": row.id,
                "userId": row.user_id,
                "username": users[row.user_id].username if row.user_id in users else "",
                "roleName": row.role_name or "未命名角色",
                "title": row.title or "",
                "model": row.model or "",
                "updatedAt": row.updated_at.isoformat() + "Z",
            }
            for row in rows
        ]
    }


@router.get("/conversations/{conversation_id}/messages")
def conversation_messages(
    conversation_id: str,
    request: Request,
    limit: int = 200,
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> dict:
    conversation = db.get(Conversation, conversation_id)
    if conversation is None:
        raise api_error(404, "CONVERSATION_NOT_FOUND", "会话不存在")

    limit = max(1, min(limit, 500))
    rows = db.scalars(
        select(Message)
        .where(Message.conversation_id == conversation_id)
        .order_by(Message.created_at.desc())
        .limit(limit)
    ).all()
    rows.reverse()

    _audit(
        db,
        admin,
        "CONVERSATION_VIEW",
        "CONVERSATION",
        conversation_id,
        {"messages": len(rows)},
        client_ip(request),
    )
    db.commit()

    return {
        "conversation": {
            "id": conversation.id,
            "userId": conversation.user_id,
            "roleName": conversation.role_name or "未命名角色",
            "title": conversation.title or "",
        },
        "items": [
            {
                "id": row.id,
                "role": row.author_role,
                "content": row.content,
                "createdAt": row.created_at.isoformat() + "Z",
            }
            for row in rows
        ],
    }


@router.get("/keys")
def list_user_keys(
    user_id: str = "",
    limit: int = 100,
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> dict:
    limit = max(1, min(limit, 200))
    stmt = select(UserApiKey).order_by(UserApiKey.updated_at.desc()).limit(limit)
    if user_id.strip():
        stmt = stmt.where(UserApiKey.user_id == user_id.strip())
    rows = db.scalars(stmt).all()
    users = _user_map(db, {row.user_id for row in rows})
    return {
        "items": [
            {
                "id": row.id,
                "userId": row.user_id,
                "username": users[row.user_id].username if row.user_id in users else "",
                "provider": row.provider,
                "baseUrl": row.base_url,
                "model": row.model,
                "keyHint": row.key_hint,
                "disabled": bool(row.disabled),
                "updatedAt": row.updated_at.isoformat() + "Z",
            }
            for row in rows
        ]
    }


@router.post("/keys")
def create_user_key(
    payload: AdminKeyCreate,
    request: Request,
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> dict:
    target = db.get(User, payload.userId)
    if target is None:
        raise api_error(404, "USER_NOT_FOUND", "用户不存在")

    base_url = payload.baseUrl.strip().rstrip("/")
    if not base_url.startswith(("http://", "https://")):
        raise api_error(400, "BASE_URL_INVALID", "Base URL 必须以 http:// 或 https:// 开头")

    provider = payload.provider.strip()[:32] or "openai-compatible"
    now = utcnow()
    row = db.scalar(
        select(UserApiKey).where(
            UserApiKey.user_id == target.id, UserApiKey.provider == provider
        )
    )
    cipher = encrypt_secret(payload.apiKey.strip())
    hint = payload.apiKey.strip()[-4:]

    if row is None:
        row = UserApiKey(
            id=new_id(),
            user_id=target.id,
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
    if not target.active_model_id:
        row.is_active = 1
        target.active_model_id = row.id

    _audit(
        db,
        admin,
        "KEY_CREATE",
        "user_api_key",
        row.id,
        {"userId": target.id, "provider": provider, "model": row.model},
        client_ip(request),
    )
    db.commit()

    return {
        "id": row.id,
        "userId": row.user_id,
        "username": target.username,
        "provider": row.provider,
        "baseUrl": row.base_url,
        "model": row.model,
        "contextLength": row.context_length,
        "keyHint": row.key_hint,
        "disabled": bool(row.disabled),
        "updatedAt": row.updated_at.isoformat() + "Z",
    }


@router.delete("/keys/{key_id}")
def delete_user_key(
    key_id: str,
    request: Request,
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> dict:
    row = db.get(UserApiKey, key_id)
    if row is None:
        raise api_error(404, "KEY_NOT_FOUND", "密钥不存在")
    _audit(
        db,
        admin,
        "KEY_DELETE",
        "USER_KEY",
        row.id,
        {"userId": row.user_id, "provider": row.provider},
        client_ip(request),
    )
    db.delete(row)
    db.commit()
    return {"ok": True}
