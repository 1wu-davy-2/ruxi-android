from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, model_validator


class CodeRequest(BaseModel):
    email: EmailStr
    birthDate: str | None = None
    adultConfirmed: bool = False
    purpose: Literal["REGISTER", "LOGIN", "RESET"]


class RegisterRequest(BaseModel):
    username: str = Field(min_length=2, max_length=24)
    phone: str = Field(min_length=6, max_length=32)
    email: EmailStr
    gender: Literal["MALE", "FEMALE", "OTHER"] = "OTHER"
    birthDate: date | None = None
    adultConfirmed: bool = False
    password: str = Field(min_length=8, max_length=20)
    code: str = Field(min_length=8, max_length=8)


class LoginRequest(BaseModel):
    identifier: str = Field(min_length=3, max_length=190)
    password: str | None = Field(default=None, max_length=128)
    code: str | None = Field(default=None, min_length=8, max_length=8)

    @model_validator(mode="after")
    def require_credential(self) -> "LoginRequest":
        if not self.password and not self.code:
            raise ValueError("请填写密码或验证码")
        return self


class ResetPasswordRequest(BaseModel):
    email: EmailStr
    code: str = Field(min_length=8, max_length=8)
    password: str = Field(min_length=8, max_length=20)


class SetPasswordRequest(BaseModel):
    password: str = Field(min_length=8, max_length=20)


class UsageConsumeRequest(BaseModel):
    idempotencyKey: str = Field(min_length=6, max_length=80)
    conversationId: str | None = Field(default=None, max_length=36)
    kind: Literal["CHAT", "AGENT_EXTRACT", "COMPACT"] = "CHAT"


class QuotaUpdateRequest(BaseModel):
    plan: Literal["FREE", "PRO", "VIP", "ADMIN"] = "FREE"
    quotaTotal: int = Field(ge=0, le=1_000_000)


class AdminLoginRequest(BaseModel):
    username: str = Field(min_length=2, max_length=32)
    password: str = Field(min_length=1, max_length=128)


class BanRequest(BaseModel):
    reason: str = Field(min_length=1, max_length=200)


class ApiKeyUpsert(BaseModel):
    provider: str = Field(default="openai-compatible", max_length=32)
    baseUrl: str = Field(min_length=8, max_length=255)
    model: str = Field(min_length=1, max_length=64)
    apiKey: str = Field(min_length=8, max_length=512)
    contextLength: int | None = Field(default=None, ge=1000, le=2_000_000)
    active: bool = False


class SyncConversation(BaseModel):
    id: str
    roleCardId: str = ""
    roleName: str = ""
    title: str = ""
    model: str = ""
    createdAt: int
    updatedAt: int
    deletedAt: int | None = None


class SyncMessage(BaseModel):
    id: str
    conversationId: str
    role: str
    content: str
    createdAt: int
    updatedAt: int
    deletedAt: int | None = None


class SyncPushRequest(BaseModel):
    conversations: list[SyncConversation] = Field(default_factory=list)
    messages: list[SyncMessage] = Field(default_factory=list)


class ModelPreferenceUpsert(BaseModel):
    activeModelId: str = Field(default="", max_length=64)


class AdminKeyCreate(ApiKeyUpsert):
    userId: str = Field(min_length=1, max_length=36)
