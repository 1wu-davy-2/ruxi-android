# ruxi-android · 入戏

成人向角色扮演文字对话的 Android 客户端（个人自用，侧载安装，不上架应用商店）。

## 当前进度

- **阶段一**：调研完成 → `RESEARCH-ruxi.md`
- **阶段二**：技术设计与模块拆分 → `TECH-DESIGN-ruxi.md`
- **v0.1（已交付）**：年龄门禁 + 角色卡 + 本地对话 + 流式生成 + 引用 + 安全词 + 中转入配置；CI 出包 `ruxi-debug-apk`
- **v0.2（当前）**：修复首装无限 Loading；接入云端账号（邮箱验证码注册/登录、会话恢复、封禁状态）；底部导航与账号页视觉重做
- **v0.3（已交付）**：预制 6 个角色、会话列表与 15 分钟定时同步、成年勾选后发码的注册流程、API Key 云端上传；Web 只保留管理端（用户/会话/密钥/审计）
- **v0.4（当前）**：必须登录后才能进入；邮箱/手机号 + 密码登录（密码可显示）、验证码登录备用、找回密码、旧账号首次用验证码登录后设密码；注册先弹成年确认（否→拒绝页），字段顺序邮箱→验证码→昵称→手机号→密码→确认密码，注册后跳登录；三步新手指引；底栏改为聊天/预设/我的；管理端显示用户密码状态
- **v0.5（当前）**：会员额度体系（FREE 每月 30 次，后台可调）、每次 AI 聊天向服务端扣次数并幂等防重、App 长期免登录（refresh 365 天）、Web 管理员记住登录（30 天长期令牌）、管理端可调整用户等级与额度；登录/me 返回用户信息与额度
- **v0.6.1（当前）**：8 位邮箱验证码（服务端与 App 统一）、注册表单改为「昵称 → 手机号 → 密码 → 确认密码 → 邮箱 → 验证码」、新增自适应启动图标、验证码邮件改为 HTML 富文本模板、启动时可按 `.env` 自动创建内置测试账号（`SEED_TEST_USER`）
- **v0.6**：预设导入（ST V2/V3 JSON 与 PNG 卡、ChatGPT `conversations.json`、JSONL、纯文本/Markdown），本地解析 + 转化报告 + 可选 AI 字段抽取，全部写入 Room/SQLite；本地弱 Agent（每轮独立会话、Top-K 片段检索、绝不喂全文）；1M 上下文窗口可改、真实 usage 优先的用量条、默认 50% 触发压缩且旧消息本机可恢复；字段抽取与压缩摘要也计入额度
- **v0.7（进行中）**：UI 层 React 重写（`webapp/`）——全部页面、底部标签、预设/导入/我的/设置/登录注册；返回栈修复（预设→新建→返回回到预设）；深浅色 + 高对比 + 大字号；PWA 可安装。原生 `app/` 仍是旧版，APK 待接 Capacitor 壳
- **v0.7.1（本次）**：交互与信息架构修正 —— 管理端分区接真路由并按需加载、空状态补主操作、侧栏换图标、删掉重复品牌区与已下线登录页代码；App 端修复「当前模型」永远显示未配置、上下文用量条默认收起、Agent 开关移入操作面板、会话支持长按重命名/删除
  - 截图复核后收尾：审计动作与目标类型补全中文映射（`KEY_CREATE` / `KEY_DELETE` / `USER_QUOTA_UPDATE` / `CONVERSATION_VIEW`），审计行改自适应列宽，长动作名不再和目标列粘连；用户表操作列 92→136px 让「额度 / 封禁」并排，行高 89→59px；压缩管理端页脚，900px 屏可一屏装下；App 官方模型空状态去掉 `.env` / `OFFICIAL_MODELS` 运维文案，该提示移到管理端
- **v0.8（待做）**：服务端增量拉取（换机恢复）、导入内容向量检索、完整自动化回归

## 云端 Web（PC）

- 前端：React 18 + TypeScript + Vite（`web/`）
- 后端：Python 3.12 + FastAPI + SQLAlchemy + MariaDB（`server/app/`）
- 邮件：QQ SMTP（465/SSL），验证码 10 分钟有效、5 次尝试上限、60 秒频控
- 管理端：用户检索、封禁/解封、额度调整、密钥管理、会话查看、审计日志
- 迁移：Flyway 风格，应用启动时自动按 `V<n>__*.sql` 执行并校验 sha256（`server/app/migrations_runner.py`），失败则不提供服务
- React App 与服务端同源部署在 `/app/`，管理端在 `/`（左侧菜单布局）
- 管理端分区各自有独立 URL：`#/admin/users` · `#/admin/conversations` · `#/admin/keys` · `#/admin/audit`，刷新、分享链接、浏览器后退都能回到正确分区；各分区按需加载，不再一进页面就并发拉四个接口
- 模型接入：官方模型由服务端 `OFFICIAL_LLM_*` 提供并代理；用户可在 App 里添加自己的中转站配置，加密同步云端，选中自有配置不扣云端次数
- 扣费在 `/api/llm/chat/completions` 内部完成：官方模型扣 1 次，自有配置不扣；App 不再自行扣费，避免绕过
- 内置测试账号：`test@ruxi.app / Ruxi1234`（由 `.env` 的 `SEED_TEST_USER` 控制，上线前请关闭或改密码）
- 部署：单容器同时托管 API 与静态页，见 `DEPLOY-web.md`

本地开发：

```bash
# 后端（读取 server/.env）
set -a && . server/.env && set +a
python -m uvicorn app.main:app --app-dir server --reload --port 8000

# 前端（Vite 代理 /api 到 8000）
cd web && npm install && npm run dev
```

Docker：

```bash
cp server/.env.example server/.env   # 填真实值
docker compose up -d --build
```

> v0.1 是**本地优先**版本：对话与角色卡都在设备上，不依赖服务器即可使用；云端库已建好，等 v0.2 接入。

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

# 2) 应用迁移（容器启动时会自动执行；这一步仅用于手动检查/修复）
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

- 首次进入的年龄门禁：生日 < 18 直接阻断，资料只存本机
- 角色卡：名字、一句话、人物描述、性格、说话方式、示例对话、底线、安全词
- 对话：流式输出、停止生成、自动引用上一句、清空会话
- 每次请求都把「底线 + 安全词」注入 system prompt；说出安全词时端侧短路，不发请求
- 运行期修改 Base URL / 模型名 / API Key，无需重新编译
- 地址归一化：`.../v1`、完整 `.../chat/completions` 都能识别，404 时自动换候选
- SSE 增量解析（CRLF 跨块、多行 data、注释心跳）
- 错误分类：401/403、404、413、429、5xx、上下文超限、网络异常
- API Key：AndroidKeyStore AES-256-GCM 加密后存 DataStore，不使用已废弃的 `EncryptedSharedPreferences`
- 本地 Room 数据库：角色卡 / 会话 / 消息，事务写入

## 安全须知

- 仓库中**不包含**任何 API Key、SMTP 口令、数据库密码
- `.env` / 密钥文件已在 `.gitignore` 中排除
- 明文 HTTP 仅为兼容局域网中转站，云端 API 强制 HTTPS

## 待办

- [ ] 固定 debug 签名（当前 CI 每次运行会重新生成 debug keystore，升级安装需先卸载）
- [ ] v0.2：服务端 `server:auth`（发码前校验 18+）+ 消息增量同步
- [ ] SQLCipher 整库加密 POC
- [ ] 上下文压缩（三档阈值）与摘要
- [ ] 场景卡 / 世界书 / 记忆条目
