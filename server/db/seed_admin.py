#!/usr/bin/env python3
"""创建管理员账号。

口令来源优先级：
1. 环境变量 RUXI_ADMIN_PASSWORD（不打印）
2. 未设置则随机生成 20 位，并只在本次输出中打印一次

哈希：PBKDF2-HMAC-SHA256 / 600000 轮 / 16 字节随机盐
格式：pbkdf2_sha256$<iterations>$<salt_b64>$<hash_b64>
（Kotlin 侧可用 PBKDF2WithHmacSHA256 直接校验）
"""
from __future__ import annotations

import base64
import hashlib
import os
import secrets
import sys
import uuid

import pymysql

ITERATIONS = 600_000
ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*"


def require_env(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        print(f"[seed-admin] missing env: {name}", file=sys.stderr)
        raise SystemExit(2)
    return value


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    derived = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, ITERATIONS, dklen=32)
    return "pbkdf2_sha256${}${}${}".format(
        ITERATIONS,
        base64.b64encode(salt).decode("ascii"),
        base64.b64encode(derived).decode("ascii"),
    )


def main() -> int:
    username = os.environ.get("RUXI_ADMIN_USERNAME", "admin").strip() or "admin"
    provided = os.environ.get("RUXI_ADMIN_PASSWORD", "").strip()
    generated = not provided
    password = provided or "".join(secrets.choice(ALPHABET) for _ in range(20))

    conn = pymysql.connect(
        host=require_env("RUXI_DB_HOST"),
        port=int(os.environ.get("RUXI_DB_PORT", "3306")),
        user=require_env("RUXI_DB_USER"),
        password=require_env("RUXI_DB_PASS"),
        database=require_env("RUXI_DB_NAME"),
        charset="utf8mb4",
        autocommit=True,
        connect_timeout=10,
    )
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT id FROM admins WHERE username = %s", (username,))
            row = cur.fetchone()
            if row:
                print(f"[seed-admin] admin '{username}' already exists (id={row[0]}), nothing changed")
                return 0

            admin_id = str(uuid.uuid4())
            cur.execute(
                """
                INSERT INTO admins (id, username, password_hash, role, status, must_change_password)
                VALUES (%s, %s, %s, 'SUPER_ADMIN', 'ACTIVE', 1)
                """,
                (admin_id, username, hash_password(password)),
            )
            cur.execute(
                """
                INSERT INTO admin_audit_logs (admin_id, action, target_type, target_id, detail, request_ip)
                VALUES (%s, 'ADMIN_BOOTSTRAP', 'ADMIN', %s, %s, NULL)
                """,
                (admin_id, admin_id, '{"source":"seed_admin.py"}'),
            )
            print(f"[seed-admin] created '{username}' id={admin_id}")
    finally:
        conn.close()

    if generated:
        print("[seed-admin] one-time password (store it now, then change it after first login):")
        print(f"  ADMIN_USERNAME={username}")
        print(f"  ADMIN_PASSWORD={password}")
    else:
        print("[seed-admin] password taken from RUXI_ADMIN_PASSWORD (not printed)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
