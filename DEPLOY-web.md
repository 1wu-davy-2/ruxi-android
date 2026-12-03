# 云端 Web 部署（Docker）

## 离线部署包

项目下的 `deploy/ruxi/` 是**可直接上传的完整目录**（源码 + Dockerfile + compose + 已填好的 `.env`），并附带 `deploy/ruxi-web-deploy.zip` 单文件包。该目录含真实密钥，已被 `.gitignore` 排除，不会进入仓库。

上传后只需：`cd ruxi && bash start.sh`。详见包内 `README.txt`。

### 构建报 `Could not find a version that satisfies the requirement uvicorn`

不是版本写错（0.34.0 在 PyPI 与各镜像都存在），是宿主机到索引源的请求超时/被截断。部署包已默认使用**腾讯云 PyPI 镜像**，并带 5 次重试与官方源兜底。

若仍失败，在 `server/.env` 或部署包 `.env` 里追加后重建：

```bash
PIP_INDEX_URL=https://mirrors.aliyun.com/pypi/simple
```

（阿里云与腾讯云镜像均已实测可拉到 `uvicorn==0.34.0`；清华源在部分网络下会返回空索引。）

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
