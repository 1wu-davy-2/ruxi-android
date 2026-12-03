# ruxi-android · 入戏

成人向角色扮演文字对话的 Android 客户端（个人自用，侧载安装，不上架应用商店）。

## 当前进度

- **阶段一**：调研完成 → `RESEARCH-ruxi.md`
- **阶段二**：技术设计与模块拆分 → `TECH-DESIGN-ruxi.md`
- **阶段三 · 模块一**：项目骨架 + `core-network`（接入点配置、Key 加密存储、SSE 流式）—— 已通过 CI，APK 可下载

## 技术栈

- Kotlin 2.0.21 / Jetpack Compose（Material 3）
- Room 3.x（后续模块接入）
- OkHttp 4.12 + kotlinx.serialization
- AndroidKeyStore + DataStore（API Key 加密存储）

## 云端数据库（MariaDB 11.4）

已建库：`ruxi`（utf8mb4 / utf8mb4_unicode_ci），17 张表、20 个外键。

```bash
# 1) 准备环境变量（不要把真实口令写进仓库）
cp server/.env.example server/.env
# 编辑 server/.env 填入 RUXI_DB_*

# 2) 应用迁移（幂等，带校验和）
set -a && . server/.env && set +a
python server/db/migrate.py

# 3) 初始化管理员（口令留空则随机生成并只打印一次）
python server/db/seed_admin.py
```

表结构：`users` / `devices` / `refresh_tokens` / `verification_codes` / `admins` / `admin_refresh_tokens` / `admin_audit_logs` / `role_cards` / `scene_cards` / `world_entries` / `conversations` / `messages` / `conversation_summaries` / `memory_facts` / `change_log` / `app_config` / `schema_migrations`。

> 按 N6 决策：消息正文**明文入库**，传输层用 TLS；管理员可审查与封号，操作写入 `admin_audit_logs`。

## 构建

> 本机没有 Android SDK，构建统一走 GitHub Actions。

推送到 `main` 后，在 Actions 页面下载 `ruxi-debug-apk` 产物（首次构建约 2–3 分钟，APK 约 10 MB）。

> 当前使用 CI 临时生成的 debug 签名，**每次构建签名不同**：安装新版前需要先卸载旧版。固定签名会在模块二补上。

```bash
git init
git remote add origin https://github.com/1wu-davy-2/ruxi-android.git
git add .
git commit -m "chore: bootstrap skeleton and core-network"
git branch -M main
git push -u origin main
```

## 已实现

- 运行期修改 Base URL / 模型名，无需重新编译
- 自动归一化 `.../v1` 与完整 `.../chat/completions`，连接测试会依次尝试候选地址
- SSE 增量解析（支持 `\r\n` 跨块、多行 data、注释心跳）
- 错误分类：401/403、404、413、429、5xx、上下文超限、网络异常
- API Key：AndroidKeyStore AES-256-GCM 加密后存 DataStore，不使用已废弃的 `EncryptedSharedPreferences`

## 安全须知

- 仓库中**不包含**任何 API Key、SMTP 口令、数据库密码
- `.env` / 密钥文件已在 `.gitignore` 中排除
- 明文 HTTP 仅为兼容局域网中转站，云端 API 强制 HTTPS

## 待办

- [ ] 固定 debug 签名（当前 CI 每次运行会重新生成 debug keystore，升级安装需先卸载）
- [ ] Room 数据层与 SQLCipher POC
- [ ] 账号注册 / 18+ 门禁 / 邮箱验证码
- [ ] 角色卡、对话、压缩、同步
