#!/usr/bin/env python3
"""生成可直接上传服务器的部署包：deploy/ruxi/ 与 deploy/ruxi-web-deploy.zip

包内含源码、Dockerfile、compose、已填好的 .env，默认使用国内镜像源构建。
真实密钥只写入本地 deploy/ 目录（已被 .gitignore 排除），不会进入仓库。
"""
from __future__ import annotations

import pathlib
import shutil

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "deploy" / "ruxi"

COMPOSE = """services:
  web:
    build:
      context: .
      dockerfile: server/Dockerfile
      args:
        PIP_INDEX_URL: ${PIP_INDEX_URL:-https://mirrors.cloud.tencent.com/pypi/simple}
        PIP_EXTRA_INDEX_URL: ${PIP_EXTRA_INDEX_URL:-}
        NPM_REGISTRY: ${NPM_REGISTRY:-https://registry.npmmirror.com}
    image: ruxi-web:latest
    env_file:
      - .env
    ports:
      - "8000:8000"
    restart: unless-stopped
"""

START = """#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -f .env ]; then
  echo "[ruxi] 缺少 .env，无法启动" >&2
  exit 1
fi

if docker compose version >/dev/null 2>&1; then
  COMPOSE="docker compose"
elif command -v docker-compose >/dev/null 2>&1; then
  COMPOSE="docker-compose"
else
  echo "[ruxi] 未找到 docker compose，请先安装 Docker 与 Compose 插件" >&2
  exit 1
fi

echo "[ruxi] 开始构建镜像（首次约 2-5 分钟）…"
$COMPOSE up -d --build

echo
echo "[ruxi] 等待应用启动（启动时会自动执行数据库迁移）…"
if command -v curl >/dev/null 2>&1; then
  ready=0
  for _ in $(seq 1 45); do
    if curl -fsS http://127.0.0.1:8000/api/health >/dev/null 2>&1; then
      ready=1
      break
    fi
    sleep 2
  done
  if [ "$ready" -ne 1 ]; then
    echo "[ruxi] 应用未在 90 秒内就绪，最近日志：" >&2
    $COMPOSE logs --tail=80 web >&2 || true
    exit 1
  fi
else
  sleep 10
fi
echo "[ruxi] 应用已就绪。迁移记录：docker compose logs web | grep ruxi.migrate"

echo
$COMPOSE ps
echo
echo "[ruxi] 清理悬空镜像与过期构建缓存…"
docker image prune -f >/dev/null 2>&1 || true
docker builder prune -f --keep-storage 2GB >/dev/null 2>&1 || true
echo
echo "[ruxi] 完成。健康检查：curl http://127.0.0.1:8000/api/health"
echo "[ruxi] 浏览器访问：http://<服务器公网IP>:8000/"
"""

README = """入戏 · 云端 Web 部署包
======================

本目录已包含：React 前端源码、FastAPI 后端、Dockerfile、docker-compose.yml、
以及已填好的 .env。上传后无需修改任何文件。

构建默认使用国内镜像源（腾讯云 PyPI + npmmirror），海外服务器可在 .env 里加：
  PIP_INDEX_URL=https://pypi.org/simple
  NPM_REGISTRY=https://registry.npmjs.org

一、上传
  把整个 ruxi 目录上传到服务器，例如：
    /opt/ruxi

二、构建并启动
  cd /opt/ruxi
  bash start.sh

  首次构建约 2-5 分钟。
  应用启动时会自动执行数据库迁移（Flyway 风格：按 V1、V2…顺序执行，
  成功后写入 schema_migrations 并校验 sha256）。迁移失败时应用不会启动，
  start.sh 会打印最近日志并退出，不会出现「容器是新的、库是旧的」导致的 500。
  需要临时关闭自动迁移时，在 .env 里设 AUTO_MIGRATE=false。

三、检查
  docker compose ps
  docker compose logs -f --tail=100 web
  curl http://127.0.0.1:8000/api/health

四、开放端口
  腾讯云安全组放行 TCP 8000，然后访问：
    管理端   http://<服务器公网IP>:8000/
    React App http://<服务器公网IP>:8000/app/

五、管理员
  用户名 admin
  口令见交付记录（首次登录后请修改）

六、常见问题
  - pip 找不到版本：先确认服务器能访问 mirrors.cloud.tencent.com；
    不行就把 .env 的 PIP_INDEX_URL 换成 https://mirrors.aliyun.com/pypi/simple
  - npm 安装慢：把 .env 的 NPM_REGISTRY 换成 https://registry.npmmirror.com
  - 8000 被占用：改 docker-compose.yml 里 "8000:8000" 左侧端口
  - 数据库连不上：确认 .env 的 RUXI_DB_HOST 可达，且 3306 对本机放行
  - 启动失败且日志里有 ruxi.migrate：多半是账号没有 CREATE/ALTER 权限，
    或历史迁移文件被改过（会报 checksum 不一致）。修正后重启，已执行版本会跳过
  - 邮件发不出：QQ 邮箱必须用授权码而非登录密码；看 logs 里的 smtp 报错
  - 重新构建：再次执行 bash start.sh（会复用 Docker 层缓存）
  - 构建结束会自动执行 docker image prune 与 builder prune（缓存保留 2GB）
  - 停止：docker compose down

安全提醒
  .env 含数据库口令与邮箱授权码，不要提交 Git、不要转发。
  上线前确认 DEV_RETURN_CODE=false（当前已是 false）。
"""


def main() -> None:
    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / "server").mkdir(parents=True)
    (OUT / "web").mkdir(parents=True)

    shutil.copy2(ROOT / "server" / "Dockerfile", OUT / "server" / "Dockerfile")
    shutil.copy2(ROOT / "server" / "requirements.txt", OUT / "server" / "requirements.txt")
    shutil.copytree(
        ROOT / "server" / "app",
        OUT / "server" / "app",
        ignore=shutil.ignore_patterns("__pycache__", "*.pyc"),
        dirs_exist_ok=True,
    )
    shutil.copytree(
        ROOT / "server" / "db",
        OUT / "server" / "db",
        ignore=shutil.ignore_patterns("__pycache__", "*.pyc"),
        dirs_exist_ok=True,
    )
    shutil.copytree(
        ROOT / "web",
        OUT / "web",
        ignore=shutil.ignore_patterns("node_modules", "dist", ".vite", ".gitignore"),
        dirs_exist_ok=True,
    )
    shutil.copytree(
        ROOT / "webapp",
        OUT / "webapp",
        ignore=shutil.ignore_patterns(
            "node_modules", "dist", ".playwright-cli", "screenshots", "*.log"
        ),
        dirs_exist_ok=True,
    )
    shutil.copy2(ROOT / "server" / ".env", OUT / ".env")

    (OUT / ".dockerignore").write_text(
        "**/__pycache__\n**/node_modules\n**/dist\n.env\n", encoding="utf-8"
    )
    (OUT / "docker-compose.yml").write_text(COMPOSE, encoding="utf-8")
    (OUT / "start.sh").write_text(START, encoding="utf-8", newline="\n")
    (OUT / "README.txt").write_text(README, encoding="utf-8", newline="\n")

    zip_path = shutil.make_archive(
        str(ROOT / "deploy" / "ruxi-web-deploy"), "zip", root_dir=ROOT / "deploy", base_dir="ruxi"
    )
    print(f"bundle: {OUT}")
    print(f"zip:    {zip_path}")


if __name__ == "__main__":
    main()
