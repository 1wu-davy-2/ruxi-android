#!/usr/bin/env python3
"""极简迁移器：按 V<number>__<desc>.sql 顺序执行，并把校验和记录到 schema_migrations。

用法：
    export RUXI_DB_HOST=... RUXI_DB_PORT=3306 RUXI_DB_USER=... RUXI_DB_PASS=... RUXI_DB_NAME=ruxi
    python server/db/migrate.py

凭据只从环境变量读取，脚本本身不保存任何口令。
"""
from __future__ import annotations

import hashlib
import os
import re
import sys
from pathlib import Path

import pymysql
from pymysql.constants import CLIENT

MIGRATION_DIR = Path(__file__).resolve().parent / "migration"


def require_env(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        print(f"[migrate] missing env: {name}", file=sys.stderr)
        raise SystemExit(2)
    return value


def connect():
    return pymysql.connect(
        host=require_env("RUXI_DB_HOST"),
        port=int(os.environ.get("RUXI_DB_PORT", "3306")),
        user=require_env("RUXI_DB_USER"),
        password=require_env("RUXI_DB_PASS"),
        database=require_env("RUXI_DB_NAME"),
        charset="utf8mb4",
        autocommit=True,
        connect_timeout=10,
        client_flag=CLIENT.MULTI_STATEMENTS,
    )


def version_of(path: Path) -> int:
    match = re.match(r"V(\d+)__", path.name)
    if not match:
        raise ValueError(f"bad migration filename: {path.name}")
    return int(match.group(1))


def main() -> int:
    files = sorted(MIGRATION_DIR.glob("V*__*.sql"), key=version_of)
    if not files:
        print("[migrate] no migration files found")
        return 1

    conn = connect()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS schema_migrations (
                    version     INT UNSIGNED NOT NULL,
                    description VARCHAR(128) NOT NULL,
                    checksum    CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
                    applied_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
                    PRIMARY KEY (version)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
                """
            )
            cur.execute("SELECT version, checksum FROM schema_migrations")
            applied = {int(v): c for v, c in cur.fetchall()}

            for path in files:
                version = version_of(path)
                sql = path.read_text(encoding="utf-8")
                checksum = hashlib.sha256(sql.encode("utf-8")).hexdigest()

                if version in applied:
                    if applied[version] != checksum:
                        print(
                            f"[migrate] ERROR: {path.name} was modified after being applied",
                            file=sys.stderr,
                        )
                        return 1
                    print(f"[migrate] skip  V{version} {path.name}")
                    continue

                print(f"[migrate] apply V{version} {path.name} ...", flush=True)
                cur.execute(sql)
                while cur.nextset():
                    pass
                cur.execute(
                    "INSERT INTO schema_migrations (version, description, checksum) VALUES (%s, %s, %s)",
                    (version, path.stem, checksum),
                )
                print(f"[migrate] done  V{version}")

            cur.execute("SHOW TABLES")
            tables = sorted(row[0] for row in cur.fetchall())
            print(f"[migrate] tables ({len(tables)}): {', '.join(tables)}")
    finally:
        conn.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
