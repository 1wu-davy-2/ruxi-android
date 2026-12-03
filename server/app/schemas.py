from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, EmailStr, Field


class CodeRequest(BaseModel):
    email: EmailStr
    birthDate: str | None = None
    purpose: Literal["REGISTER", "LOGIN"]


class RegisterRequest(BaseModel):
    username: str = Field(min_length=2, max_length=24)
    phone: str = Field(min_length=6, max_length=32)
    email: EmailStr
    gender: Literal["MALE", "FEMALE", "OTHER"]
    birthDate: date
    code: str = Field(min_length=6, max_length=6)


class LoginRequest(BaseModel):
    identifier: str = Field(min_length=3, max_length=190)
    code: str = Field(min_length=6, max_length=6)


class AdminLoginRequest(BaseModel):
    username: str = Field(min_length=2, max_length=32)
    password: str = Field(min_length=1, max_length=128)


class BanRequest(BaseModel):
    reason: str = Field(min_length=1, max_length=200)
