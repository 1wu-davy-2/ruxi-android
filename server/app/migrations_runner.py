"""Flyway 风格的数据库迁移执行器。

应用启动时自动调用，也可以在宿主机上单独执行：

    python server/db/migrate.py

规则：
- 只认 `V<数字>__<描述>.sql`，按版本号升序执行；
- 每个文件执行成功后把版本号与 sha256 写入 `schema_migrations`；
- 已执行的版本校验和不一致时直接失败（禁止悄悄改历史迁移）；
- 通过 MariaDB `GET_LOCK` 串行化，多个实例同时启动只有一个会真正迁移；
- 数据库暂时连不上会重试，重试耗尽后抛错让容器退出，由 restart 策略再次尝试。
"""
from __future__ import annotations

import hashlib
import logging
import os
import re
import time
from pathlib import Path

import pymysql
from pymysql.constants import CLIENT

logger = logging.getLogger("ruxi.migrate")

LOCK_NAME = "ruxi_schema_migration"


class MigrationError(RuntimeError):
    pass


class FatalMigrationError(MigrationError):
    """配置或命名错误：重试没有意义，直接失败。"""


class ChecksumMismatch(FatalMigrationError):
    pass


def _require_env(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        raise FatalMigrationError(f"缺少环境变量 {name}")
    return value


def _connect() -> pymysql.connections.Connection:
    return pymysql.connect(
        host=_require_env("RUXI_DB_HOST"),
        port=int(os.environ.get("RUXI_DB_PORT", "3306")),
        user=_require_env("RUXI_DB_USER"),
        password=_require_env("RUXI_DB_PASS"),
        database=_require_env("RUXI_DB_NAME"),
        charset="utf8mb4",
        autocommit=True,
        connect_timeout=10,
        client_flag=CLIENT.MULTI_STATEMENTS,
    )


def _migration_dir() -> Path:
    candidates: list[Path] = []
    override = os.environ.get("RUXI_MIGRATIONS_DIR", "").strip()
    if override:
        candidates.append(Path(override))

    here = Path(__file__).resolve()
    # 镜像内：/app/app/migrations_runner.py -> /app/db/migration
    candidates.append(here.parent.parent / "db" / "migration")
    # 兼容把 migration 放进 app 包的布局
    candidates.append(here.parent / "migration")
    # 仓库布局：server/app/../../db/migration
    candidates.append(here.parent.parent.parent / "db" / "migration")

    for candidate in candidates:
        if candidate.is_dir():
            return candidate
    raise FatalMigrationError(
        "找不到迁移目录，已尝试：" + "、".join(str(item) for item in candidates)
    )


def _version_of(path: Path) -> int:
    match = re.match(r"V(\d+)__", path.name)
    if not match:
        raise FatalMigrationError(f"迁移文件命名不合法：{path.name}")
    return int(match.group(1))


def _ensure_table(cur) -> None:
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


def _run_once(files: list[Path]) -> list[int]:
    connection = _connect()
    applied_now: list[int] = []
    try:
        with connection.cursor() as cur:
            cur.execute("SELECT GET_LOCK(%s, %s)", (LOCK_NAME, 30))
            row = cur.fetchone()
            if not row or row[0] != 1:
                raise MigrationError("另一个实例正在执行迁移，稍后重试")
            try:
                _ensure_table(cur)
                cur.execute("SELECT version, checksum FROM schema_migrations")
                applied = {int(version): checksum for version, checksum in cur.fetchall()}

                for path in files:
                    version = _version_of(path)
                    sql = path.read_text(encoding="utf-8")
                    checksum = hashlib.sha256(sql.encode("utf-8")).hexdigest()

                    if version in applied:
                        if applied[version] != checksum:
                            raise ChecksumMismatch(
                                f"{path.name} 在已执行后被修改（版本 {version}），"
                                "请新增一个迁移文件而不是改历史文件"
                            )
                        logger.info("skip V%d %s（已执行）", version, path.name)
                        continue

                    logger.info("apply V%d %s ...", version, path.name)
                    cur.execute(sql)
                    while cur.nextset():
                        pass
                    cur.execute(
                        "INSERT INTO schema_migrations (version, description, checksum) "
                        "VALUES (%s, %s, %s)",
                        (version, path.stem, checksum),
                    )
                    applied_now.append(version)
                    logger.info("done V%d", version)
            finally:
                try:
                    cur.execute("SELECT RELEASE_LOCK(%s)", (LOCK_NAME,))
                except Exception:  # noqa: BLE001 - 连接已断开时无需再报错
                    pass
    finally:
        connection.close()
    return applied_now


def run_migrations(retries: int = 5, retry_delay: float = 3.0) -> list[int]:
    """执行所有待应用的迁移，返回本次实际应用的版本号列表。"""
    files = sorted(_migration_dir().glob("V*__*.sql"), key=_version_of)
    if not files:
        logger.warning("没有找到迁移文件，跳过")
        return []

    last_error: Exception | None = None
    for attempt in range(1, retries + 1):
        try:
            applied = _run_once(files)
            total = len(files)
            logger.info(
                "迁移完成：本次应用 %d 个，共 %d 个版本", len(applied), total
            )
            return applied
        except FatalMigrationError:
            raise
        except Exception as exc:  # noqa: BLE001 - 需要区分可重试的数据库连接问题
            last_error = exc
            if attempt >= retries:
                break
            logger.warning(
                "迁移失败（%s），%.0f 秒后重试 %d/%d", exc, retry_delay, attempt, retries
            )
            time.sleep(retry_delay)

    raise MigrationError(f"数据库迁移失败：{last_error}")
