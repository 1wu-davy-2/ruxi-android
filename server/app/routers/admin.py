from __future__ import annotations

from datetime import timedelta

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..deps import client_ip, get_current_admin
from ..errors import api_error
from ..models import Admin, AdminAuditLog, RefreshToken, User
from ..schemas import AdminLoginRequest, BanRequest
from ..security import create_access_token, utcnow, verify_password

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
        "birthDate": user.birth_date.isoformat(),
        "status": user.status,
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

    token = create_access_token(admin.id, "admin", {"role": admin.role})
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


@router.get("/audit")
def audit_logs(
    limit: int = 50,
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
