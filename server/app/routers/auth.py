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
from ..schemas import (
    CodeRequest,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
    SetPasswordRequest,
)
from ..security import (
    age_of,
    create_access_token,
    generate_code,
    hash_code,
    hash_password,
    hash_token,
    new_id,
    new_refresh_token,
    password_error,
    utcnow,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["auth"])

COOKIE_NAME = "ruxi_refresh"
COOKIE_PATH = "/api/auth"
CODE_TTL = timedelta(minutes=10)
MAX_ATTEMPTS = 5
LOGIN_MAX_FAILURES = 5
LOGIN_LOCK_SECONDS = 60


def public_user(user: User) -> dict:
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
        "createdAt": user.created_at.isoformat() + "Z",
    }


def _parse_birth_date(raw: str | None) -> date | None:
    if not raw:
        return None
    try:
        return date.fromisoformat(raw.strip())
    except ValueError:
        raise api_error(400, "BIRTHDATE_INVALID", "出生日期格式应为 YYYY-MM-DD")


def _latest_code(db: Session, email: str, purpose: str) -> VerificationCode | None:
    return db.scalar(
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


def _assert_adult(birth: date | None, adult_confirmed: bool) -> None:
    """新版只做成年确认；旧版仍可用出生日期，两条路径都要达到 18+。"""
    if birth is not None:
        if age_of(birth) < 18:
            raise api_error(403, "AGE_RESTRICTED", "未满 18 周岁，无法注册或登录")
        return
    if not adult_confirmed:
        raise api_error(403, "AGE_RESTRICTED", "请先确认你已年满 18 周岁")


def _assert_password(password: str) -> None:
    reason = password_error(password)
    if reason:
        raise api_error(400, "PASSWORD_WEAK", reason)


def _check_login_lock(user: User, now) -> None:
    if user.locked_until is not None and user.locked_until > now:
        seconds = int((user.locked_until - now).total_seconds()) + 1
        raise api_error(429, "LOGIN_LOCKED", f"密码错误次数过多，请 {seconds} 秒后再试")


def _clear_login_guard(user: User) -> None:
    if user.failed_attempts or user.locked_until is not None:
        user.failed_attempts = 0
        user.locked_until = None


def _register_password_failure(db: Session, user: User, now) -> None:
    user.failed_attempts = (user.failed_attempts or 0) + 1
    if user.failed_attempts >= LOGIN_MAX_FAILURES:
        user.failed_attempts = 0
        user.locked_until = now + timedelta(seconds=LOGIN_LOCK_SECONDS)
        db.commit()
        raise api_error(429, "LOGIN_LOCKED", "密码错误次数过多，账号已锁定 60 秒")
    db.commit()
    remain = LOGIN_MAX_FAILURES - user.failed_attempts
    raise api_error(401, "PASSWORD_INVALID", f"密码不正确，还可尝试 {remain} 次")


def _revoke_all_sessions(db: Session, user_id: str, now) -> None:
    tokens = db.scalars(
        select(RefreshToken).where(
            RefreshToken.user_id == user_id,
            RefreshToken.revoked_at.is_(None),
        )
    ).all()
    for token in tokens:
        token.revoked_at = now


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
    birth = _parse_birth_date(payload.birthDate)
    if payload.purpose == "REGISTER":
        _assert_adult(birth, payload.adultConfirmed)
    elif birth is not None:
        _assert_adult(birth, payload.adultConfirmed)

    email = str(payload.email).lower()
    now = utcnow()

    exists = db.scalar(select(User.id).where(User.email == email))
    if payload.purpose in ("LOGIN", "RESET") and exists is None:
        raise api_error(404, "EMAIL_NOT_REGISTERED", "该邮箱尚未注册")
    if payload.purpose == "REGISTER" and exists is not None:
        raise api_error(409, "ACCOUNT_EXISTS", "该邮箱已被注册")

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
    _assert_adult(payload.birthDate, payload.adultConfirmed)
    _assert_password(payload.password)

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
        adult_confirmed=1,
        password_hash=hash_password(payload.password),
        failed_attempts=0,
        locked_until=None,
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
    user = db.scalar(select(User).where(or_(User.email == identifier, User.phone == identifier)))
    if user is None:
        raise api_error(404, "ACCOUNT_NOT_FOUND", "账号不存在，请先注册")
    if user.status == "BANNED":
        raise api_error(403, "ACCOUNT_BANNED", "账号已被封禁，请联系管理员")

    now = utcnow()
    _check_login_lock(user, now)

    if payload.password:
        if user.password_hash is None:
            raise api_error(
                401,
                "PASSWORD_NOT_SET",
                "该账号尚未设置密码，请用验证码登录后设置密码",
            )
        if not verify_password(payload.password, user.password_hash):
            _register_password_failure(db, user, now)
        _clear_login_guard(user)
    else:
        # 验证码登录保留为备用通道，也是旧账号首次设密码的入口。
        _verify_code(db, user.email, "LOGIN", payload.code or "")
        _clear_login_guard(user)

    db.commit()
    access = _issue_session(db, user, response)
    return {"accessToken": access, "user": public_user(user)}


@router.post("/reset-password")
def reset_password(
    payload: ResetPasswordRequest,
    response: Response,
    db: Session = Depends(get_db),
) -> dict:
    _assert_password(payload.password)
    email = str(payload.email).lower()
    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        raise api_error(404, "EMAIL_NOT_REGISTERED", "该邮箱尚未注册")
    if user.status == "BANNED":
        raise api_error(403, "ACCOUNT_BANNED", "账号已被封禁，请联系管理员")

    _verify_code(db, email, "RESET", payload.code)

    now = utcnow()
    user.password_hash = hash_password(payload.password)
    user.failed_attempts = 0
    user.locked_until = None
    user.updated_at = now
    _revoke_all_sessions(db, user.id, now)
    db.commit()

    access = _issue_session(db, user, response)
    return {"accessToken": access, "user": public_user(user)}


@router.post("/set-password")
def set_password(
    payload: SetPasswordRequest,
    response: Response,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    if user.status == "BANNED":
        raise api_error(403, "ACCOUNT_BANNED", "账号已被封禁，请联系管理员")
    if user.password_hash is not None:
        raise api_error(409, "PASSWORD_ALREADY_SET", "该账号已设置密码，请使用找回密码")

    _assert_password(payload.password)
    now = utcnow()
    user.password_hash = hash_password(payload.password)
    user.failed_attempts = 0
    user.locked_until = None
    user.updated_at = now
    _revoke_all_sessions(db, user.id, now)
    db.commit()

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
