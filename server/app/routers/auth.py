from __future__ import annotations

from datetime import date, timedelta

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from ..config import settings
from ..db import get_db
from ..deps import client_ip, get_current_user
from ..errors import api_error
from ..mailer import send_code_email
from ..models import RefreshToken, User, VerificationCode
from ..schemas import CodeRequest, LoginRequest, RegisterRequest
from ..security import (
    age_of,
    create_access_token,
    generate_code,
    hash_code,
    hash_token,
    new_id,
    new_refresh_token,
    utcnow,
)

router = APIRouter(prefix="/auth", tags=["auth"])

COOKIE_NAME = "ruxi_refresh"
COOKIE_PATH = "/api/auth"
CODE_TTL = timedelta(minutes=10)
MAX_ATTEMPTS = 5


def public_user(user: User) -> dict:
    return {
        "id": user.id,
        "username": user.username,
        "email": user.email,
        "phone": user.phone,
        "gender": user.gender,
        "birthDate": user.birth_date.isoformat(),
        "status": user.status,
        "createdAt": user.created_at.isoformat() + "Z",
    }


def _parse_birth_date(raw: str | None) -> date | None:
    if not raw:
        return None
    try:
        return date.fromisoformat(raw.strip())
    except ValueError:
        raise api_error(400, "BIRTHDATE_INVALID", "出生日期格式应为 YYYY-MM-DD")


def _latest_code(db: Session, email: str, purpose: str) -> VerificationCode | None:    return db.scalar(
        select(VerificationCode)
        .where(
            VerificationCode.email == email,
            VerificationCode.purpose == purpose,
            VerificationCode.consumed_at.is_(None),
        )
        .order_by(VerificationCode.id.desc())
        .limit(1)
    )


def _verify_code(db: Session, email: str, purpose: str, code: str) -> None:
    row = _latest_code(db, email, purpose)
    now = utcnow()
    if row is None or row.expires_at < now:
        raise api_error(400, "CODE_INVALID", "验证码无效或已过期")
    if row.attempts >= MAX_ATTEMPTS:
        raise api_error(429, "CODE_ATTEMPTS_EXCEEDED", "尝试次数过多，请重新获取验证码")
    if row.code_hash != hash_code(email, purpose, code):
        row.attempts += 1
        db.commit()
        raise api_error(400, "CODE_INVALID", "验证码不正确")
    row.consumed_at = now
    db.commit()


def _issue_session(db: Session, user: User, response: Response) -> str:
    access = create_access_token(user.id, "user")
    raw, hashed = new_refresh_token()
    now = utcnow()
    db.add(
        RefreshToken(
            id=new_id(),
            user_id=user.id,
            device_id=None,
            token_hash=hashed,
            expires_at=now + timedelta(days=settings.refresh_ttl_days),
            created_at=now,
        )
    )
    db.commit()
    response.set_cookie(
        COOKIE_NAME,
        raw,
        max_age=settings.refresh_ttl_days * 86400,
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
        path=COOKIE_PATH,
    )
    return access


@router.post("/code")
async def send_code(
    payload: CodeRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> dict:
    if payload.purpose == "REGISTER":
        birth = _parse_birth_date(payload.birthDate)
        if birth is None:
            raise api_error(400, "BIRTHDATE_REQUIRED", "请填写出生日期")
        if age_of(birth) < 18:
            raise api_error(403, "AGE_RESTRICTED", "未满 18 周岁，无法注册或登录")
    elif payload.birthDate:
        birth = _parse_birth_date(payload.birthDate)
        if birth is not None and age_of(birth) < 18:
            raise api_error(403, "AGE_RESTRICTED", "未满 18 周岁，无法注册或登录")

    email = str(payload.email).lower()
    now = utcnow()

    if payload.purpose == "LOGIN":
        exists = db.scalar(select(User.id).where(User.email == email))
        if exists is None:
            raise api_error(404, "EMAIL_NOT_REGISTERED", "该邮箱尚未注册")

    recent = db.scalar(
        select(func.count())
        .select_from(VerificationCode)
        .where(
            VerificationCode.email == email,
            VerificationCode.created_at >= now - timedelta(minutes=1),
        )
    )
    if recent:
        raise api_error(429, "CODE_TOO_FREQUENT", "发送太频繁，请 60 秒后再试")

    hourly = db.scalar(
        select(func.count())
        .select_from(VerificationCode)
        .where(
            VerificationCode.email == email,
            VerificationCode.created_at >= now - timedelta(hours=1),
        )
    )
    if hourly and hourly >= 5:
        raise api_error(429, "CODE_HOURLY_LIMIT", "一小时内发送次数过多，请稍后再试")

    code = generate_code()
    row = VerificationCode(
        email=email,
        purpose=payload.purpose,
        code_hash=hash_code(email, payload.purpose, code),
        expires_at=now + CODE_TTL,
        attempts=0,
        consumed_at=None,
        request_ip=client_ip(request),
        created_at=now,
    )
    db.add(row)
    db.commit()

    try:
        await run_in_threadpool(send_code_email, email, code)
    except Exception:
        row.consumed_at = utcnow()
        db.commit()
        raise api_error(502, "EMAIL_SEND_FAILED", "验证码邮件发送失败，请稍后重试")

    return {
        "ok": True,
        "expiresIn": int(CODE_TTL.total_seconds()),
        "devCode": code if settings.dev_return_code else None,
    }


@router.post("/register")
def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> dict:
    if age_of(payload.birthDate) < 18:
        raise api_error(403, "AGE_RESTRICTED", "未满 18 周岁，无法注册")

    email = str(payload.email).lower()
    username = payload.username.strip()
    phone = payload.phone.strip()

    conflict = db.scalar(
        select(User.id).where(
            or_(User.username == username, User.email == email, User.phone == phone)
        )
    )
    if conflict is not None:
        raise api_error(409, "ACCOUNT_EXISTS", "用户名、邮箱或手机号已被使用")

    _verify_code(db, email, "REGISTER", payload.code)

    now = utcnow()
    user = User(
        id=new_id(),
        username=username,
        phone=phone,
        email=email,
        gender=payload.gender,
        birth_date=payload.birthDate,
        email_verified_at=now,
        phone_verified_at=None,
        status="ACTIVE",
        ban_reason=None,
        banned_at=None,
        banned_by=None,
        created_at=now,
        updated_at=now,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise api_error(409, "ACCOUNT_EXISTS", "用户名、邮箱或手机号已被使用")

    access = _issue_session(db, user, response)
    return {"accessToken": access, "user": public_user(user)}


@router.post("/login")
def login(
    payload: LoginRequest,
    response: Response,
    db: Session = Depends(get_db),
) -> dict:
    identifier = payload.identifier.strip().lower()
    if "@" not in identifier:
        raise api_error(400, "EMAIL_REQUIRED", "请使用邮箱登录（手机号暂未开通短信验证）")

    user = db.scalar(select(User).where(User.email == identifier))
    if user is None:
        raise api_error(404, "ACCOUNT_NOT_FOUND", "该邮箱尚未注册")
    if user.status == "BANNED":
        raise api_error(403, "ACCOUNT_BANNED", "账号已被封禁，请联系管理员")

    _verify_code(db, identifier, "LOGIN", payload.code)

    access = _issue_session(db, user, response)
    return {"accessToken": access, "user": public_user(user)}


@router.post("/refresh")
def refresh(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> dict:
    raw = request.cookies.get(COOKIE_NAME)
    if not raw:
        raise api_error(401, "REFRESH_MISSING", "会话已过期，请重新登录")

    row = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_token(raw)))
    now = utcnow()
    if row is None or row.revoked_at is not None or row.expires_at < now:
        raise api_error(401, "REFRESH_INVALID", "会话已过期，请重新登录")

    user = db.get(User, row.user_id)
    if user is None:
        raise api_error(401, "USER_NOT_FOUND", "账号不存在")
    if user.status == "BANNED":
        raise api_error(403, "ACCOUNT_BANNED", "账号已被封禁")

    row.revoked_at = now
    access = _issue_session(db, user, response)
    return {"accessToken": access, "user": public_user(user)}


@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> dict:
    raw = request.cookies.get(COOKIE_NAME)
    if raw:
        row = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_token(raw)))
        if row is not None and row.revoked_at is None:
            row.revoked_at = utcnow()
            db.commit()
    response.delete_cookie(COOKIE_NAME, path=COOKIE_PATH)
    return {"ok": True}


@router.get("/me")
def me(user: User = Depends(get_current_user)) -> dict:
    return {"user": public_user(user)}
