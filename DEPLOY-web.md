# 云端 Web 部署（Docker）

## 离线部署包

项目下的 `deploy/ruxi/` 是**可直接上传的完整目录**（源码 + Dockerfile + compose + 已填好的 `.env`），并附带 `deploy/ruxi-web-deploy.zip` 单文件包。该目录含真实密钥，已被 `.gitignore` 排除，不会进入仓库。

上传后只需：`cd ruxi && bash start.sh`。

### 两个前端入口

镜像会构建两套前端：

- `/`：原来的 React 管理端（用户、额度、审计）
- `/app/`：新的 React App（聊天、预设、导入、我的、设置）

两者共用同一个 FastAPI、同一个数据库和同一套登录/额度接口。`/app/` 是 Hash 路由，刷新任意页面都不会 404；PWA 的 manifest 与 Service Worker 也在 `/app/` 下。

### 两个前端入口

镜像会构建两套前端：

- `/`：原来的 React 管理端（用户、额度、审计）
- `/app/`：新的 React App（聊天、预设、导入、我的、设置）

两者共用同一个 FastAPI、同一个数据库和同一套登录/额度接口。`/app/` 是 Hash 路由，刷新任意页面都不会 404；PWA 的 manifest 与 Service Worker 也在 `/app/` 下。

### 迁移在应用启动时自动执行（Flyway 风格）

镜像里随包带了 `db/migration/V*.sql`，容器启动时 `app.migrations_runner` 会自动：

- 按 `V<数字>__<描述>.sql` 升序执行；
- 每个版本成功后把版本号与 sha256 写入 `schema_migrations`；
- 已执行版本的校验和不一致时**拒绝启动**，禁止悄悄修改历史迁移；
- 用 MariaDB `GET_LOCK` 串行化，多副本同时启动时只有一个真正执行；
- 数据库短暂不可用时重试 5 次；最终失败则应用不启动，`start.sh` 打印最近日志后退出。

因此**不需要**在宿主机装 Python 依赖，也不需要 `docker cp`。启动日志里能看到 `ruxi.migrate` 的 apply / skip 记录：

```bash
docker compose logs web | grep ruxi.migrate
```

排障：

- 提示 checksum 不一致 → 某个已执行的 SQL 被改过，请新增迁移文件，不要改历史文件；
- 提示 Unknown column → 确认镜像确实是新构建的（`docker compose up -d --build`）；
- 需要临时跳过迁移：`.env` 里设 `AUTO_MIGRATE=false`（仅排障用，关闭后要自行保证库结构）。

### 迁移版本说明

- V4：给 `users` 加密码哈希与失败锁定字段、允许 `birth_date` 为空（注册改为成年确认）、
  给 `verification_codes.purpose` 增加 `RESET`。旧账号 `password_hash` 为空，用验证码登录后
  App 会强制引导设置密码。
- V5：给 `users` 加会员等级与额度字段，新建 `usage_events` 流水表（幂等扣次数）。
  同时在 `.env` 中把 `REFRESH_TTL_DAYS` 改为 365（App 长期免登录），并新增
  `ADMIN_TOKEN_TTL_DAYS=30`（Web 管理端记住登录）。

迁移器按版本号判断，已执行过的版本自动跳过，只执行缺失的部分；应用每次启动都会做这个检查。

### 内置测试账号

`.env` 里开启后，应用首次启动会自动创建一个测试账号（已存在则跳过）：

```dotenv
SEED_TEST_USER=true
TEST_USER_EMAIL=test@ruxi.app
TEST_USER_PASSWORD=Ruxi1234
```

默认额度 9999 次、PRO 等级，邮箱已验证，可直接在 App 用邮箱 + 密码登录。**对公网开放前请改成 `SEED_TEST_USER=false`，或至少更换密码。**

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
