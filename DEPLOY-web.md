# 云端 Web 部署（Docker）

## 离线部署包

项目下的 `deploy/ruxi/` 是**可直接上传的完整目录**（源码 + Dockerfile + compose + 已填好的 `.env`），并附带 `deploy/ruxi-web-deploy.zip` 单文件包。该目录含真实密钥，已被 `.gitignore` 排除，不会进入仓库。

上传后只需：`cd ruxi && bash start.sh`。新版 `start.sh` 会在容器启动后自动执行数据库迁移（幂等），迁移失败会直接退出，不再出现「容器是新的、库是旧的」导致的 500。详见包内 `README.txt`。

已经用旧版 `start.sh` 启动过的服务器，手动补一次迁移即可（容器内已装 pymysql，无需在宿主机装依赖）：

```bash
cd ruxi
CID="$(docker compose ps -q web)"
docker exec "$CID" mkdir -p /app/db/migration
docker cp server/db/migrate.py "$CID:/app/db/migrate.py"
docker cp server/db/migration/. "$CID:/app/db/migration/"
docker exec -w /app "$CID" python db/migrate.py
```

### v0.4 / v0.5 必须先执行数据库迁移

新版服务端会读取 `users.password_hash / failed_attempts / locked_until` 等字段，
**未执行 V4 迁移就直接启动会导致接口 500**。在服务器上执行（部署包内已含迁移文件；迁移器幂等，V1–V3 已执行的会跳过）：

```bash
cd ruxi
set -a && . ./.env && set +a
python3 server/db/migrate.py
bash start.sh
```

- V4：给 `users` 加密码哈希与失败锁定字段、允许 `birth_date` 为空（注册改为成年确认）、
  给 `verification_codes.purpose` 增加 `RESET`。旧账号 `password_hash` 为空，用验证码登录后
  App 会强制引导设置密码。
- V5：给 `users` 加会员等级与额度字段，新建 `usage_events` 流水表（幂等扣次数）。
  同时在 `.env` 中把 `REFRESH_TTL_DAYS` 改为 365（App 长期免登录），并新增
  `ADMIN_TOKEN_TTL_DAYS=30`（Web 管理端记住登录）。

迁移器会自动判断版本，已执行过的 V1–V4 都会跳过，只执行 V5。

### 构建在 pip 阶段失败

两种表现，原因不同：

| 报错 | 原因 | 处理 |
|---|---|---|
| `Could not find a version ... (from versions: none)` | 索引页请求被截断/超时 | 部署包默认腾讯云 PyPI 镜像 |
| `ReadTimeoutError ... files.pythonhosted.org` | 额外索引把流量引到官方文件站 | 部署包默认**不再**追加官方源 |

部署包默认只走 `https://mirrors.cloud.tencent.com/pypi/simple`，并带 5 次重试与 60s 超时。已按服务器平台（cp312 / manylinux x86_64）实际下载验证：21 个依赖（含 `uvicorn[standard]` 的 uvloop/httptools/watchfiles）全部可解析。

需要额外源时显式给：

```bash
# 可选，默认空
PIP_EXTRA_INDEX_URL=https://pypi.org/simple
```

备选镜像（同样实测可拉到 `uvicorn==0.34.0`）：

```bash
PIP_INDEX_URL=https://mirrors.aliyun.com/pypi/simple
```

## 形态

单容器：FastAPI 提供 `/api/*`，同一进程托管 React 构建产物（`/`）。
数据库是外部 MariaDB（101.43.75.72:3306），容器内不跑数据库。

```
浏览器 ──HTTP:8000──▶ ruxi-web 容器
                        ├─ /api/*  FastAPI
                        └─ /*      React 静态页
                        └─────────▶ MariaDB（外网/内网）
                        └─────────▶ smtp.qq.com:465
```

## 构建

CI（`.github/workflows/docker.yml`）在 push 到 `main` 时构建并推送：

```
ghcr.io/1wu-davy-2/ruxi-web:latest
ghcr.io/1wu-davy-2/ruxi-web:<commit-sha>
```

镜像构建阶段会先跑 `npm run build`，前端编译失败则镜像不会产出。

## 部署（服务器上）

### 方式 A：用 CI 构建好的镜像（推荐）

```bash
mkdir -p /opt/ruxi && cd /opt/ruxi
# 放入 docker-compose.yml 与 server/.env

echo "$GHCR_PAT" | docker login ghcr.io -u 1wu-davy-2 --password-stdin
RUXI_IMAGE=ghcr.io/1wu-davy-2/ruxi-web:latest docker compose pull
RUXI_IMAGE=ghcr.io/1wu-davy-2/ruxi-web:latest docker compose up -d
```

### 方式 B：服务器本地构建

```bash
git clone git@github.com:1wu-davy-2/ruxi-android.git /opt/ruxi-src
cd /opt/ruxi-src
cp server/.env.example server/.env   # 填真实值
docker compose up -d --build
```

## 环境变量（server/.env）

| 变量 | 说明 |
|---|---|
| `RUXI_DB_*` | MariaDB 连接信息 |
| `JWT_SECRET` | ≥32 字符随机串，`openssl rand -base64 48` |
| `ACCESS_TTL_MINUTES` | 默认 15 |
| `REFRESH_TTL_DAYS` | 默认 30 |
| `EMAIL_MODE` | `smtp` 真发信；`log` 只打日志 |
| `SMTP_HOST/PORT/USER/PASSWORD/FROM` | QQ 邮箱用 465 + SSL + 授权码 |
| `DEV_RETURN_CODE` | 仅联调时 `true`，**线上必须 false** |
| `COOKIE_SECURE` | 有 HTTPS 时设 `true` |
| `CORS_ORIGINS` | 同源部署留空 |

## 验证

```bash
curl http://127.0.0.1:8000/api/health
# {"ok":true,"service":"ruxi-web"}

docker compose logs -f --tail=100 web
```

浏览器打开 `http://<服务器IP>:8000/`，注册页应出现；注册会真实发信到填写的邮箱。

## 上线前必须做

1. `DEV_RETURN_CODE=false`，否则任何人能在响应里拿到验证码。
2. `COOKIE_SECURE=true` 并配 HTTPS（Caddy/Nginx）。当前只有 IP，先跑 HTTP，但会话 Cookie 会明文传输。
3. 3306 安全组只放行服务器内网/固定 IP，不要对 `0.0.0.0/0`。
4. 换掉默认管理员口令，并在管理端确认 `must_change_password` 已处理。
5. QQ 邮箱授权码一旦泄漏，去 QQ 邮箱设置里「删除/重新生成」。
6. 容器不要用 root 之外的特权；本镜像默认非 root 运行需另加 `USER`（当前为默认 root，后续可加固）。

## 备份

- 数据库每日 `mariadb-dump`，保留 7 天；备份文件加密后再上传。
- 容器本身无状态，重建不影响数据。
