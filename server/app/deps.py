from __future__ import annotations

import jwt
from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .db import get_db
from .errors import api_error
from .models import Admin, User
from .security import decode_token

bearer = HTTPBearer(auto_error=False)


def client_ip(request: Request) -> str | None:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()[:45]
    return request.client.host[:45] if request.client else None


def _credentials(credentials: HTTPAuthorizationCredentials | None) -> str:
    if credentials is None or not credentials.credentials:
        raise api_error(401, "UNAUTHORIZED", "缺少访问令牌")
    return credentials.credentials


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> User:
    token = _credentials(credentials)
    try:
        payload = decode_token(token, "user")
    except jwt.PyJWTError:
        raise api_error(401, "TOKEN_INVALID", "登录状态已失效，请重新登录")
    user = db.get(User, payload.get("sub"))
    if user is None or user.status == "DELETED":
        raise api_error(401, "USER_NOT_FOUND", "账号不存在")
    return user


def get_current_admin(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> Admin:
    token = _credentials(credentials)
    try:
        payload = decode_token(token, "admin")
    except jwt.PyJWTError:
        raise api_error(401, "ADMIN_TOKEN_INVALID", "管理员登录已失效")
    admin = db.get(Admin, payload.get("sub"))
    if admin is None or admin.status != "ACTIVE":
        raise api_error(403, "ADMIN_DISABLED", "管理员账号不可用")
    return admin
