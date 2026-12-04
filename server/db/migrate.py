#!/usr/bin/env python3
"""兼容入口：迁移逻辑统一在 `app.migrations_runner`。

正常情况下不需要手动执行：后端启动时会自动迁移。
需要单独检查或修复时：

    export RUXI_DB_HOST=... RUXI_DB_PORT=3306 RUXI_DB_USER=... RUXI_DB_PASS=... RUXI_DB_NAME=ruxi
    python server/db/migrate.py

凭据只从环境变量读取，脚本本身不保存任何口令。
"""
from __future__ import annotations

import logging
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.migrations_runner import run_migrations  # noqa: E402

if __name__ == "__main__":
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    applied = run_migrations()
    print(f"[migrate] 完成，本次应用 {len(applied)} 个版本：{applied}")
