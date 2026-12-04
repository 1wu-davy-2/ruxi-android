from __future__ import annotations

import logging
from datetime import timedelta

from sqlalchemy import or_, select

from .config import settings
from .db import SessionLocal
from .models import User
from .security import hash_password, new_id, utcnow

logger = logging.getLogger("ruxi.seed")

TEST_USERNAME = "测试用户"
TEST_PHONE = "19900000000"


def seed_test_user() -> bool:
    """内置测试账号：邮箱与密码从 .env 读取，已存在则跳过。"""
    if not settings.seed_test_user:
        return False

    email = settings.test_user_email.strip().lower()
    password = settings.test_user_password
    if not email or len(password) < 8:
        logger.warning("测试账号配置不完整，跳过创建")
        return False

    with SessionLocal() as db:
        if db.scalar(select(User.id).where(User.email == email)) is not None:
            logger.info("测试账号已存在：%s", email)
            return False

        conflict = db.scalar(
            select(User.id).where(or_(User.username == TEST_USERNAME, User.phone == TEST_PHONE))
        )
        if conflict is not None:
            logger.warning("测试账号的用户名或手机号已被占用，跳过创建")
            return False

        now = utcnow()
        db.add(
            User(
                id=new_id(),
                username=TEST_USERNAME,
                phone=TEST_PHONE,
                email=email,
                gender="OTHER",
                birth_date=None,
                adult_confirmed=1,
                email_verified_at=now,
                password_hash=hash_password(password),
                failed_attempts=0,
                status="ACTIVE",
                plan="PRO",
                quota_total=9_999,
                quota_used=0,
                quota_reset_at=now + timedelta(days=30),
                created_at=now,
                updated_at=now,
            )
        )
        db.commit()

    logger.info(
        "已创建内置测试账号 %s（密码见 .env 的 TEST_USER_PASSWORD，额度 9999 次）", email
    )
    return True
