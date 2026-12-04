from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache
from urllib.parse import quote_plus


def _env(name: str, default: str | None = None, required: bool = False) -> str:
    value = os.getenv(name, default)
    if required and (value is None or value.strip() == ""):
        raise RuntimeError(f"missing required env: {name}")
    return (value or "").strip()


@dataclass(frozen=True)
class Settings:
    db_host: str
    db_port: int
    db_user: str
    db_password: str
    db_name: str
    jwt_secret: str
    secrets_key: str
    access_ttl_minutes: int
    refresh_ttl_days: int
    admin_token_ttl_days: int
    email_mode: str
    smtp_host: str
    smtp_port: int
    smtp_user: str
    smtp_password: str
    smtp_from: str
    cookie_secure: bool
    dev_return_code: bool
    cors_origins: str
    auto_migrate: bool
    official_llm_base: str
    official_llm_key: str
    official_models: str
    seed_test_user: bool
    test_user_email: str
    test_user_password: str

    @property
    def database_url(self) -> str:
        user = quote_plus(self.db_user)
        password = quote_plus(self.db_password)
        return (
            f"mysql+pymysql://{user}:{password}"
            f"@{self.db_host}:{self.db_port}/{self.db_name}?charset=utf8mb4"
        )

    @property
    def smtp_configured(self) -> bool:
        return bool(self.smtp_host and self.smtp_user and self.smtp_password)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    secret = _env("JWT_SECRET", required=True)
    if len(secret) < 32:
        raise RuntimeError("JWT_SECRET must be at least 32 characters")
    return Settings(
        db_host=_env("RUXI_DB_HOST", required=True),
        db_port=int(_env("RUXI_DB_PORT", "3306")),
        db_user=_env("RUXI_DB_USER", required=True),
        db_password=_env("RUXI_DB_PASS", required=True),
        db_name=_env("RUXI_DB_NAME", "ruxi"),
        jwt_secret=secret,
        secrets_key=_env("SECRETS_KEY", secret),
        access_ttl_minutes=int(_env("ACCESS_TTL_MINUTES", "15")),
        refresh_ttl_days=int(_env("REFRESH_TTL_DAYS", "365")),
        admin_token_ttl_days=int(_env("ADMIN_TOKEN_TTL_DAYS", "30")),
        email_mode=_env("EMAIL_MODE", "log").lower(),
        smtp_host=_env("SMTP_HOST"),
        smtp_port=int(_env("SMTP_PORT", "465")),
        smtp_user=_env("SMTP_USER"),
        smtp_password=_env("SMTP_PASSWORD"),
        smtp_from=_env("SMTP_FROM", _env("SMTP_USER")),
        cookie_secure=_env("COOKIE_SECURE", "false").lower() == "true",
        dev_return_code=_env("DEV_RETURN_CODE", "false").lower() == "true",
        cors_origins=_env("CORS_ORIGINS"),
        auto_migrate=_env("AUTO_MIGRATE", "true").lower() == "true",
        official_llm_base=_env("OFFICIAL_LLM_BASE_URL"),
        official_llm_key=_env("OFFICIAL_LLM_API_KEY"),
        official_models=_env(
            "OFFICIAL_MODELS",
            '[{"id":"deepseek-v4.1-flash","label":"DeepSeek 4.1 Flash",'
            '"model":"deepseek-flash","contextLength":1000000}]',
        ),
        seed_test_user=_env("SEED_TEST_USER", "false").lower() == "true",
        test_user_email=_env("TEST_USER_EMAIL", "test@ruxi.app"),
        test_user_password=_env("TEST_USER_PASSWORD", "Ruxi1234"),
    )


settings = get_settings()
