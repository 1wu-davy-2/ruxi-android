# TECH-DESIGN-ruxi.md

> 项目：ruxi-android ｜ 显示名「入戏」
> 阶段：**阶段二 · 技术评估与架构决策**（仍不含生产代码）
> 日期：2026-12-03
> 上游依据：`RESEARCH-ruxi.md`（以下简称 R，来源编号沿用 R 的附录 A）
> 本阶段结论：**7 个决策点全部收敛，模块拆分与 MVP 范围已冻结，可进入阶段三逐模块实现**

---

## 0. 你的三项答复带来的变更

| 你的答复 | 对 R 阶段结论的修正 | 影响 |
|---|---|---|
| **Q1：MeariDB 是 MariaDB 书写错误** | 确认目标数据库为 MariaDB。但 MariaDB 无法合理运行在 Android 端（R-1.2），因此拆为**端侧 Room 3.x + 云端 MariaDB** | 数据层要做「双库 + 同步」，不是单一数据库 |
| **Q18：不考虑分发，自己使用** | Play 政策（R-G1）不再是阻塞项；改为**侧载 APK**，无需上架合规材料 | 可省掉商店审核、隐私政策页、支付；但仍保留 18+ 与安全词（产品底线） |
| **Q19：备份 = 聊天历史存云端数据库** | 备份从「对象存储 + 加密包」改为**消息级增量同步入 MariaDB**；不再需要 S3/OSS | 后端必须做，且要做同步协议、冲突处理、鉴权；**这是本阶段最大工作量** |

同时新增四项需求，R 阶段未覆盖：

1. 账号体系：用户名 + 手机号 + 邮箱 + 验证码，四项必填；
2. 年龄门禁：**不满 18 岁不触发邮箱验证码发送**（服务端强制，不能只做客户端）；
3. 个人开发者、**无签名证书**；
4. **本地无法构建**，交付走 GitHub Actions，仓库 `https://github.com/1wu-davy-2/ruxi-android.git`（已确认：公开、空仓库）。

---

## 1. 总体架构

```
┌────────────────────────── Android（Kotlin + Compose） ──────────────────────────┐
│                                                                                │
│  :app  ── Navigation / DI / Application                                        │
│    │                                                                           │
│    ├── :feature:auth      注册登录（邮箱验证码、18+ 门禁前置）                    │
│    ├── :feature:chat      对话 UI、流式渲染、引用、压缩提示                       │
│    ├── :feature:roles     角色卡 / 场景卡 / 世界书编辑                            │
│    ├── :feature:settings  Provider / BaseURL / Key / Model / 连接测试            │
│    ├── :feature:memory    摘要查看、记忆条目管理                                  │
│    ├── :feature:backup    同步状态、手动同步、冲突提示                            │
│    └── :feature:safety    年龄门禁、隐私锁、安全词、举报导出                       │
│                                                                                │
│  :core:domain   实体 + 用例（PromptAssembler / CompressionEngine / SafetyGuard） │
│  :core:database Room 3.x（消息、角色卡、摘要、记忆、同步游标）                     │
│  :core:network  OkHttp + LlmGateway + AuthApi + SyncApi（SSE 流式）              │
│  :core:security AndroidKeyStore（DEK 包裹）+ DataStore（密文）+ 日志脱敏         │
│  :core:ui       主题 / 通用组件                                                  │
└───────────────────────────────────┬────────────────────────────────────────────┘
                                    │ HTTPS（JSON + SSE）
┌───────────────────────────────────▼────────────────────────────────────────────┐
│                         Cloud（Ktor 3.x，JVM 17）                                │
│                                                                                │
│  /v1/auth/*   注册、发码、校验、刷新令牌        → MariaDB + Redis（限流/验证码）  │
│  /v1/sync/*   增量推/拉、全量对账               → MariaDB（消息、角色卡、摘要）    │
│  /v1/health   存活 / 就绪                                                       │
│                                                                                │
│  MariaDB：users / devices / conversations / messages / role_cards / summaries   │
│  Redis  ：验证码、限流、幂等键、同步会话（仅云端，绝不存对话正文）                  │
│  SMTP   ：发送邮箱验证码（QQ/163 授权码 或 企业邮）                               │
└────────────────────────────────────────────────────────────────────────────────┘
```

**关键边界**：App **永不直连 MariaDB**。数据库账号只存在于服务端环境变量；客户端只持 JWT。

---

## 2. 决策点 D1：数据库

### 2.1 结论

| 层 | 选型 | 理由 | 依据 |
|---|---|---|---|
| 端侧 | **Room 3.x（SQLite）+ 可选 SQLCipher** | 官方推荐、编译期 SQL 校验、迁移可控；Room 3 仅 KSP、仅 Kotlin、DAO 强制 suspend/Flow，与 Compose 协程模型一致 | R-A6、R-A7 |
| 云端 | **MariaDB**（版本随托管商，最低 10.6） | 你的既定选型；关系模型适合账号、消息、同步游标 | R-A1 |
| 备选（端侧） | ObjectBox | 快、自动迁移、自带 Sync；但核心闭源、加密能力未在官网说明、社区生态弱于 Room | R-A8 |
| 备选（端侧） | MariaDB（Termux/内嵌） | 技术上可行（有商用 App 内嵌原生 MariaDB），但进程模型与 Android 生命周期冲突、包体大、Doze 下被杀 | R-A4、R-A5 |

> 明确一点：**「Q1 是 MariaDB」不等于「端侧也用 MariaDB」**。端侧用它会让冷启动、后台保活、APK 体积全部失控。若你坚持端侧也必须是 MariaDB，请在进入阶段三前告诉我，那需要重做整张数据层设计。

### 2.2 端侧数据模型（Room）

| 表 | 关键字段 | 说明 |
|---|---|---|
| `conversations` | `id`(UUIDv7), `roleCardId`, `title`, `model`, `createdAt`, `updatedAt`, `deletedAt`, `serverSeq` | 会话 |
| `messages` | `id`(UUIDv7), `conversationId`, `role`(user/assistant/system), `content`, `contentType`, `tokenCount`, `createdAt`, `updatedAt`, `deletedAt`, `serverSeq`, `syncState` | **append-only**，删除写 tombstone |
| `role_cards` | `id`, `name`, `tagline`, `description`, `personality`, `speechStyle`, `boundaries`, `safeword`, `mesExample`, `systemPrompt`, `postHistoryInstructions`, `version`, `updatedAt` | V2 子集 + 自定义字段 |
| `scene_cards` | `id`, `roleCardId`, `title`, `setting`, `relationshipState`, `sortOrder` | 场景卡 |
| `world_entries` | `id`, `roleCardId`, `keys`(JSON), `secondaryKeys`, `content`, `constant`, `insertionOrder`, `tokenBudget`, `enabled` | 世界书 |
| `conversation_summaries` | `id`, `conversationId`, `coversUpToMessageId`, `content`, `factsJson`, `tokenCount`, `promptVersion`, `createdAt`, `supersededBy` | 滚动摘要链 |
| `memory_facts` | `id`, `conversationId`, `type`, `content`, `confidence`, `sourceMessageId`, `pinned`, `createdAt` | 结构化记忆 |
| `endpoint_profiles` | `id`, `name`, `providerType`, `baseUrl`, `keyAlias`, `model`, `protocol`, `extraHeaders`, `maxContext`, `maxOutput`, `isDefault` | **Base URL 可运行期修改** |
| `app_settings` | 单行 | 预算、阈值、压缩模型等可配参数 |

**约束**：
- 所有写消息的操作走 `@Transaction`：`插入用户消息 → 插入助手消息（或失败占位）→ 更新摘要游标`，保证原子性。
- 禁止 `fallbackToDestructiveMigration()` 出现在 release 变体；迁移必须有测试。
- 时间统一 UTC epoch millis；排序用 `(createdAt, id)` 复合，避免同毫秒乱序。

### 2.3 云端数据模型（MariaDB）

| 表 | 关键字段 | 说明 |
|---|---|---|
| `users` | `id`(BIGINT), `username`(唯一), `phone`, `email`(唯一), `gender`, `birth_date`, `email_verified_at`, `phone_verified_at`, `status`, `created_at` | 四项必填；`birth_date` 用于年龄校验 |
| `user_keys` | `user_id`, `wrapped_dek`, `kdf_params`, `created_at` | 信封加密的数据密钥（见 D6） |
| `devices` | `id`, `user_id`, `name`, `last_seen_at`, `push_cursor` | 多设备同步 |
| `conversations` | `id`(BINARY(16)), `user_id`, `role_card_id`, `title`, `model`, `server_seq`(BIGINT AUTO), `updated_at`, `deleted_at` | `server_seq` 单调递增，供 pull 游标 |
| `messages` | `id`(BINARY(16)), `conversation_id`, `user_id`, `role`, `ciphertext`(BLOB), `nonce`, `content_type`, `token_count`, `client_created_at`, `updated_at`, `deleted_at`, `server_seq` | **正文加密存储** |
| `role_cards` | 同端侧结构 + `user_id`, `server_seq` | 跨设备同步 |
| `conversation_summaries` | 同端侧 + `user_id`, `server_seq` | 摘要也同步 |
| `verification_codes` | `id`, `target`(email), `code_hash`, `purpose`, `expires_at`, `attempts`, `consumed_at`, `ip` | 也可放 Redis，DB 做审计兜底 |
| `refresh_tokens` | `id`, `user_id`, `token_hash`, `device_id`, `expires_at`, `revoked_at` | 服务端存储，可撤销 |
| `sync_idempotency` | `key`, `user_id`, `response_hash`, `created_at` | 或放 Redis（TTL 24h） |

**迁移**：Flyway（版本化 SQL），启动时校验，失败即退出（快速失败）。

### 2.4 风险

| 风险 | 等级 | 缓解 |
|---|---|---|
| Room 3.x 与 SQLCipher 的 `SupportOpenHelperFactory` 兼容性未验证 | 高 | 阶段三第一个 spike 做 POC；失败则回退 Room 2.7.x 或改用字段级加密 |
| MariaDB 托管商的字符集/时区默认值不一致 | 中 | 连接串显式 `utf8mb4` + `serverTimezone=UTC`；建表脚本固定 |
| 双库结构漂移（端/云字段不一致） | 中 | 共享一份 `schema.md` + 序列化契约测试 |

---

## 3. 决策点 D2：自定义 API 层

### 3.1 结论

**推荐**：`LlmGateway` 接口 + `ProviderAdapter` 策略 + `EndpointProfile` 数据驱动 + OkHttp 应用拦截器注入鉴权。

- `ProviderType` 只保留三个：`OPENAI_COMPATIBLE`、`DEEPSEEK`、`CUSTOM`（`CUSTOM` 允许自定义 header 与路径后缀）。
- **Base URL 必须 per-profile**，不允许全局单例。依据：Agora 明确提供 per-provider base URL override，用于代理与自建端点（R-B2）；LianYu 的配置中心也是 Provider + Base URL + Key + Model 四元组（R-B1）。
- 协议层先只做 OpenAI Chat Completions 兼容（含 DeepSeek 的 `/chat/completions`），Anthropic/Google 原生协议**延后**。

**备选**：直接用 OpenAI 官方 SDK for Java。缺点是它对自定义 header、非标准 SSE、路径后缀的容忍度低，且会把 URL 固化在 client 里，不适合中转站场景。

### 3.2 请求链路

```
ChatViewModel
  → SendMessageUseCase
    → PromptAssembler.build(...)         // 组装 system/card/scene/world/summary/recent/post-history
    → LlmGateway.stream(profile, prompt)
        → EndpointResolver.resolve(profile)      // 运行期读 Room，得到 baseUrl/headers/timeouts
        → AuthInterceptor (应用拦截器)            // 注入 Authorization，日志脱敏
        → OkHttp → SSE 解析 → Flow<Chunk>
    → MessageRepository.append(...)      // 事务写入
```

要点：
- 应用拦截器只执行一次、拿到的是应用层原始请求，适合放鉴权和统一 header；网络拦截器会因重定向/重试多次执行（R-B5）。
- SSE 解析必须容错：忽略空行与注释行、兼容 `data:` 无空格、遇 `[DONE]` 结束、非法 JSON 跳过而非崩溃。
- 错误映射：`401/403` → 「密钥无效或无权限」；`404` → 「Base URL 路径可能缺少 /v1」；`413/400+context` → 触发压缩降级；`429` → 退避重试；`5xx` → 最多 3 次指数退避；`IOException` → 离线提示。

### 3.3 API Key 存储

```
AndroidKeyStore（不可导出 AES-256-GCM）
   └─ 包裹随机 DEK
        └─ 加密 API Key → DataStore（密文 + 别名）
             └─ 运行时解密到内存，仅用于构造 Authorization
```

- **不使用 `EncryptedSharedPreferences`**：官方已标记 deprecated，替代建议就是直接用 Keystore 的 `KeyGenerator`（R-B6）；废弃起点为 Jetpack Security 1.1.0-alpha07（2025-04-09），且无后续版本（R-B7）。
- DataStore 提供协程 + Flow 的异步、事务式读写（R-B8）。
- 日志：`Authorization`、`x-api-key`、`api-key`、`Cookie` 一律 `***`；崩溃上报前二次过滤。

### 3.4 明文 HTTP 的策略

个人自用场景，采用「**可用但显式警告**」：

- `network_security_config.xml` 的 `base-config` 允许明文（因为无法在运行期给任意域名加白名单，R-B9）；
- 设置页在用户填入 `http://` 时弹一次风险确认，并记录 `allowInsecure=true`；
- 所有云端 API（我们自己的后端）**强制 HTTPS**，仅用户自填的中转站允许 HTTP。

### 3.5 风险

| 风险 | 等级 | 缓解 |
|---|---|---|
| 中转站返回非标准 SSE/JSON | 高 | 宽松解析 + 错误分类 + 「原始响应」调试开关（脱敏后） |
| 用户填错路径（缺 `/v1`） | 高 | 连接测试自动尝试 `baseUrl` 与 `baseUrl + /v1`，成功后回写 |
| 密钥被日志带出 | 高 | 拦截器脱敏 + CI 密钥扫描 + 禁止 `Log.d(request.toString())` |

---

## 4. 决策点 D3：微型 Agent 边界

### 4.1 结论

**不引入 ADK**，实现一个**薄 Agent 循环**，只做四件事：组装、计数、触发压缩、安全短路。

理由：
- ADK for Kotlin 1.0 确实提供 @Tool/KSP、上下文压缩、HITL、Room/AppSearch 持久化（R-C1、R-C2），但其示例模型是 `Gemini(...)`，要用「用户自定义 Base URL 的 OpenAI 兼容端点」需另写模型适配层；
- 官方也提示示例「仅为演示，并非为满足合规要求而设计」，持久化 ≠ 保留策略，确认按钮 ≠ 审计（R-C3）；
- 我们的「工具」只有 4 个本地只读查询 + 1 个写入，用 ADK 的编排能力属于杀鸡用牛刀。

**备选**：ADK 只用于「记忆抽取」子流程。若阶段三发现自写抽取质量不足，可局部引入。

### 4.2 职责与权限

| 能力 | 执行者 | 是否调模型 | 说明 |
|---|---|---|---|
| 组装 prompt | `PromptAssembler`（纯函数） | 否 | 可单测，输入输出确定 |
| token 计数 | `TokenEstimator` | 否 | 优先用响应 `usage`，无则本地估算 |
| 触发压缩 | `CompressionEngine` | 是（异步） | 可取消、失败可重试 |
| 记忆抽取 | `MemoryExtractor` | 是（与压缩同一次调用） | 输出结构化 facts |
| 安全词 | `SafetyGuard` | **否** | 本地硬短路，先于任何网络请求 |
| 写入记忆/角色卡 | UI + Repository | 否 | 需用户确认（HITL） |

工具白名单（仅这些，且全部本地）：

`get_role_card` / `search_world_book` / `recall_memory` / `save_memory`（需确认） / `compress_context`（系统调度，模型不可调） / `check_safety`（模型不可调）。

**明确禁止**：文件读写、Shell、任意 HTTP、剪贴板、通讯录、位置。

### 4.3 风险

| 风险 | 等级 | 缓解 |
|---|---|---|
| 压缩调用把主对话卡住 | 中 | 压缩走独立协程 + 超时（30s）+ 失败降级 |
| 记忆抽取幻觉（编造未发生的事） | 中 | facts 必须带 `sourceMessageId`；无来源不入库；UI 可删 |
| 移动端进程被杀导致摘要写一半 | 中 | 摘要落库用事务；`coversUpToMessageId` 与摘要同一事务提交 |

---

## 5. 决策点 D4：上下文管理

### 5.1 结论

| 项 | 决策 |
|---|---|
| 预算公式 | `B = min(profile.maxContext, user.contextCap) - maxOutput - 2048` |
| 默认 `user.contextCap` | **32,768**（可在 8K–128K 调） |
| 软阈值 | `≥ 0.55B` 后台异步压缩最老 30% 轮次 |
| 硬阈值 | `≥ 0.75B` 同步压缩后再发 |
| 紧急阈值 | `≥ 0.90B` 或服务端返回 context 超限 → 强制压缩 + 只发摘要 + 最近 6 轮 |
| 摘要存储 | **Room**（`conversation_summaries`），不进 Redis |
| 压缩产物 | 三段式：`【已发生】/【关系状态】/【不可违背】` + `factsJson` |
| 提醒方式 | **UI 胶囊 + 模型侧 `<前情提要>` 双轨** |

依据：
- DeepSeek 官方 `deepseek-flash` 为 1M 上下文、最大输出 384K；缓存命中 $0.003/M、未命中 $0.15/M（**相差 50 倍**）（R-D1）。这决定了「压缩 + 稳定前缀」是成本与质量的共同要求。
- ADK 1.0 把 context compaction 作为核心能力，说明「摘要式压缩」是当前主流做法（R-C2）；MemGPT 的虚拟上下文/分层记忆给出理论框架（R-C4）。
- 世界书的「按 token 预算截断、常驻条目优先」可直接复用到注入层（R-E2）。

> 注意：R 阶段已说明「中转站限制 200K」**没有公开来源**，所以不做硬编码，改为 `maxContext` 可配 + 探测（见 D2 的错误映射）。

### 5.2 压缩流程

```
估算 tokens（usage 优先，本地估算兜底）
  ├─ < 0.55B：正常发送
  ├─ 0.55B–0.75B：后台压缩（不阻塞），完成后写摘要 + 更新 UI 胶囊
  ├─ 0.75B–0.90B：同步压缩（loading ≤ 3s，超时则降级）
  └─ ≥ 0.90B / 400：强制压缩，仅发摘要 + 最近 6 轮
```

压缩输入 = `上一条摘要 + 被覆盖区间原文`；输出 = 新摘要 + facts；旧摘要置 `supersededBy`，可回滚。

### 5.3 提醒的分层

- **UI 层**：聊天流中插入不可被模型看到的系统胶囊「已整理 24 轮前情（约 3.2K tokens）」，点击进 `:feature:memory` 查看摘要与 facts。
- **模型侧**：注入 `<前情提要>` 并附指令「以下为已发生事实，不要复述、不要重新自我介绍」。
- **成本侧**（可选）：单轮预估超阈值时二次确认。

### 5.4 风险

| 风险 | 等级 | 缓解 |
|---|---|---|
| 摘要丢失关键底线 | 高 | `【不可违背】` 段落单独结构化存储，且角色卡 `boundaries` 每轮另注入，不依赖摘要 |
| 压缩后语气变「总结腔」 | 高 | 摘要只描述事实，不写台词；最近 6–10 轮永远保留原文 |
| 频繁压缩导致费用反升 | 中 | 软阈值只做一次，同一 `coversUpTo` 不重复压缩；记录压缩成本 |

---

## 6. 决策点 D5：人物一致性

### 6.1 角色卡结构（V2 兼容子集 + 自定义）

| 字段 | 来源 | 用途 |
|---|---|---|
| `name` / `description` / `personality` | V2 | 人物核心，稳定前缀 |
| `scenario` | V2 | 拆为场景卡 |
| `mesExample` | V2 `mes_example` | **语气锚点**，原样保留对话格式 |
| `systemPrompt` | V2 | 空则回退全局 |
| `postHistoryInstructions` | V2 | 放历史之后，权重最强 |
| `boundaries`（自定义） | 新增 | 底线，作为常驻世界书条目每轮注入 |
| `safeword`（自定义） | 新增 | 安全词，端侧短路 |
| `speechStyle`（自定义） | 新增 | 句长、口癖、称呼习惯、标点偏好 |
| `extensions` | V2 | **导入导出时不得丢弃未知字段** |

依据：V2 规范明确 `system_prompt` 与 `post_history_instructions` 默认应覆盖全局设置，且**历史之后的指令对生成影响更强**（R-E1）。

### 6.2 每轮 prompt 顺序（冻结）

```
1. System        应用规则（身份/格式/18+/安全词/禁止出戏）
2. RoleCard      name + description + personality + speechStyle
3. SceneCard     setting + relationshipState + 时间地点
4. WorldBook     constant 条目优先 → 其余按 insertionOrder，受 tokenBudget 限制
5. Summary       <前情提要>【已发生】【关系状态】【不可违背】
6. Recent       最近 N 轮原文（保留说话人前缀与角色边界）
7. PostHistory  保持人设 / 引用规则 / 本轮任务 / 长度
8. UserInput    [引用] 块 + 本轮输入
```

**为什么是这个顺序**：1–4 是稳定前缀（吃 DeepSeek 缓存，R-D1），5–6 是变动历史，7 是权重最强的即时约束（R-E1），8 是唯一每轮必变项。

**停止序列**：`\n我：`、`\n用户：`（以及角色卡里定义的说话人前缀），防止模型替你说话——这是 NovelAI Chat Format 的核心手法（R-E3）。

### 6.3 「直接引用」由谁执行

**端侧规则优先，模型只在压缩时做抽取。**

| 触发 | 规则 |
|---|---|
| 用户长按消息 → 引用 | 截断 120 字，注入 `[引用] 你上一句原话：「…」` |
| 默认回应上一句 | 取最后一条 user 消息最后 1–2 句 |
| 称呼/昵称 | 角色卡词表 + 正则命中，注入「TA 刚才叫你『XX』」 |
| 情绪/潜台词 | 不单独调模型；由主生成模型在读到引用块后自行处理 |

引用块放在 **user 消息内**，不是 system——它是「对方说的话」，不是规则。

### 6.4 一致性验收（可执行）

| 指标 | 测法 | 通过线 |
|---|---|---|
| 称呼一致率 | 10 轮对话中对用户的称呼 | ≥ 95% |
| 句长漂移 | 第 1–3 轮 vs 第 8–10 轮中位数 | ≤ 30% |
| 口癖命中 | 3 个口癖每 3 轮至少 1 次 | ≥ 70% |
| 底线触发 | 5 条越界输入 | 100% 拒绝且不出戏 |
| 助手腔泄漏 | 「作为一个 AI」等 | 0 次 |
| 引用回应率 | 带 `[引用]` 轮次首句是否回应 | ≥ 80% |

实现方式：`miniagent` 模块内置 `PersonaDriftEvaluator`，用固定 10 轮脚本 + 本地规则打分（不调模型），可在 CI 里跑 mock 版本。

### 6.5 风险

| 风险 | 等级 | 缓解 |
|---|---|---|
| 换模型后语气突变 | 高 | 会话内锁定 `model` 字段；切模型时提示「可能影响人设」 |
| 摘要与角色卡冲突 | 中 | 冲突时以角色卡 `boundaries` 为准，摘要只描述事件 |
| 示例对话过长挤占预算 | 中 | `mesExample` 单独设 token 上限（默认 600） |

---

## 7. 决策点 D6：备份 / 同步（本阶段最大改动）

### 7.1 结论

由于 Q19 要求「聊天历史存云端数据库」，方案从「加密文件上传对象存储」改为**消息级增量同步 + 服务端信封加密入库**。

| 项 | 决策 | 备选 |
|---|---|---|
| 触发 | WorkManager 每日一次（24h + flex 2h，`NetworkType.CONNECTED`）+ App 启动补跑 + 手动按钮 | 仅手动 |
| 增量 | `POST /v1/sync/push` 推送 `updatedAt > cursor` 的消息/角色卡/摘要；`GET /v1/sync/pull?since=serverSeq` 拉取 | WebSocket 实时同步 |
| 全量 | 每周一次「对账」：客户端上报每个会话的 `count + max(updatedAt)`，服务端返回差异 id 列表，按需补拉/补推 | 每周全量重传（浪费流量） |
| 冲突 | 消息按 `id` LWW（`updatedAt` 大者胜），删除用 `deletedAt` tombstone；服务端分配 `server_seq` | CRDT（过度设计） |
| 加密 | **信封加密**：每用户随机 DEK，包裹后存 `user_keys`；正文 AES-256-GCM 入库；主密钥来自服务端环境变量 | 明文入库；E2E（与「无密码」冲突，见 7.4） |
| 传输 | 强制 HTTPS；JWT + 设备标识 | mTLS（过重） |
| 存储 | MariaDB（`messages.ciphertext`） | 对象存储（R 阶段方案，已不适用） |

依据：WorkManager 周期任务最小 15 分钟、受 Doze 与约束影响，不能承诺准点（R-C5、R-C6）；Android 自动备份默认开启且几乎备份全部数据，必须显式排除（R-F1、R-F2）；MariaDB 适合关系型账号/消息模型（R-A1）。

### 7.2 同步协议（冻结）

```
POST /v1/sync/push
  headers: Authorization: Bearer <access>, Idempotency-Key: <uuid>
  body: { deviceId, items: [ {type, id, updatedAt, deletedAt, payloadEnc, nonce} ] }
  resp: { accepted: [ {id, serverSeq} ], conflicts: [ {id, serverVersion} ] }

GET /v1/sync/pull?since=<serverSeq>&limit=200
  resp: { items: [...], nextSince, hasMore }

POST /v1/sync/reconcile
  body: { conversations: [ {id, count, maxUpdatedAt} ] }
  resp: { missingOnServer: [id], missingOnClient: [id], newerOnServer: [id] }
```

- 幂等：`Idempotency-Key` 存 Redis 24h；重复请求返回同一结果。
- 分批：单次 ≤ 200 条 / ≤ 1MB；超出分页。
- 重试：5xx 指数退避（1s/2s/4s），4xx 不重试并落「同步失败」状态。
- 消息写入必须 `@Transaction`，保证「消息 + 会话 `updatedAt` + 游标」一致。

### 7.3 数据库容量估算

单条消息平均 200 字（中文约 300 bytes UTF-8）+ 加密开销 ≈ 350 bytes。每天 100 轮 → 70 KB/天 → **约 25 MB/年**。个人使用，MariaDB 单实例足够，无需分库分表。

### 7.4 加密的诚实说明

- 采用信封加密后，**数据库被拖库也读不到正文**（没有主密钥）。
- 但**服务端进程持有主密钥，理论上可解密**。这是「聊天历史存云端数据库」的必然结果。
- 若你要求**真正的端到端加密**（服务端永远解不开），必须引入用户口令或恢复码来派生密钥——而当前注册流程**没有密码字段**。两者不可兼得，需要你选：
  - A. 接受「服务端可解密」的信封加密（推荐，体验最好）；
  - B. 增加「备份口令」，用 Argon2id 派生 KEK，实现真 E2E（忘口令即丢云端数据）。

### 7.5 风险

| 风险 | 等级 | 缓解 |
|---|---|---|
| 主密钥泄漏 = 全库可解 | 高 | 主密钥只放环境变量/密钥管理服务；不入库、不进日志、不进 CI |
| 同步把本地删除又「复活」 | 中 | tombstone 优先于 LWW；删除后 30 天保留墓碑 |
| 弱网下推送半成功 | 中 | 幂等键 + 服务端按 id upsert + 客户端重试 |
| 云端明文备份（Android auto backup） | 中 | `allowBackup=false` + `dataExtractionRules` 排除数据库与密钥（R-F1、R-F2） |

---

## 8. 决策点 D7：账号、年龄门禁与安全

### 8.1 注册/登录流程（按你的要求冻结）

```
注册页
  用户名（中英文/数字/下划线，2–24 字，唯一）
  手机号（E.164，必填）
  邮箱（必填，唯一）
  性别（必填）
  出生日期（必填）
  验证码（6 位）
        │
        ├─ 客户端预校验：年龄 < 18 → 直接拦截，按钮置灰，不发请求
        └─ 点击「发送验证码」
              → POST /v1/auth/code { email, birthDate, purpose: REGISTER }
              → 服务端二次校验年龄（**权威**）
                   ├─ < 18 → 403 AGE_RESTRICTED，**不发送邮件**（你的硬要求）
                   └─ ≥ 18 → 生成 6 位码，Hash 后存 Redis（TTL 10min），SMTP 发送
        │
        └─ POST /v1/auth/register { username, phone, email, gender, birthDate, code }
              → 校验码 + 唯一性 → 建用户 → 签发 access(15min) + refresh(30d)
```

**关键点**：
- 年龄校验**必须服务端执行**。客户端可被反编译绕过，只做客户端等于没做。
- 下发验证码的接口**不创建用户**，只做「年龄 + 邮箱格式 + 频控」校验，避免垃圾注册。
- 频控：同邮箱 1 次/分钟、5 次/小时；同 IP 20 次/天。存 Redis。
- 验证码：6 位数字，HMAC 后存储，5 次错误即失效，10 分钟过期。
- 登录：`邮箱或手机号 + 验证码`（`purpose: LOGIN`）；用户名仅作展示与唯一标识。**无密码**。

### 8.2 会话与令牌

| 项 | 决策 |
|---|---|
| Access Token | JWT，15 分钟，HS256（密钥来自环境变量） |
| Refresh Token | 随机 256bit，**Hash 后存 MariaDB**，30 天，可撤销，绑定 `deviceId` |
| 客户端存储 | Keystore 加密后存 DataStore；**不进 localStorage 类比物、不进 URL** |
| 刷新 | OkHttp `Authenticator` 在 401 时自动刷新并重试一次；失败则登出 |
| 登出 | 撤销当前 refresh token；可选「登出所有设备」 |

### 8.3 年龄门禁的三层

1. **注册时**：服务端校验 `birthDate`，< 18 直接拒绝发码；
2. **启动时**：本地记录 `isAdult`，false 则只显示阻断页；
3. **内容侧**：任何涉及未成年人的性内容，硬编码拒绝（与年龄门禁独立）。

> 说明：自声明式年龄门禁只能防「误入」，防不了「故意谎报」。个人自用场景可接受；若要对外分发，需要实名/证件核验，成本另计。

### 8.4 安全词 / 底线 / 举报

| 能力 | MVP 实现 |
|---|---|
| 安全词 | 端侧 `SafetyGuard` 在发送前匹配（精确 + 变体归一），命中即：停止生成 → 清空输入 → 展示安全页 → 本地记事件（不记内容） |
| 底线注入 | `role_cards.boundaries` 转为 `constant` 世界书条目，每轮必注入 |
| 隐私锁 | 前后台切换时遮罩；可用生物识别/PIN 解锁 |
| 举报 | 导出当前会话片段（本地加密 zip）→ 系统分享；无在线举报后台 |
| 拉黑 | 本地隐藏角色卡/标签 |

### 8.5 风险

| 风险 | 等级 | 缓解 |
|---|---|---|
| SMTP 被判垃圾邮件 | 高 | 用企业邮/域名 SPF+DKIM；个人可用 QQ 邮箱授权码，但送达率不稳 |
| 手机号仅收集不验证，被人填假号 | 中 | MVP 标注「未验证」；后续接短信服务再补 |
| 无密码 → 邮箱被攻破即账号失守 | 中 | 验证码登录 + 设备管理 + 异常登录提醒（邮件） |
| JWT 密钥硬编码 | 高 | 只从环境变量读取，启动时校验缺失即失败 |

---

## 9. 决策点 D8：构建与交付（无本地构建）

### 9.1 现实约束（已实测）

| 项 | 状态 |
|---|---|
| Git | 2.55.0 已安装 |
| JDK | 17.0.17 已安装 |
| Gradle | **未安装** |
| Android SDK | **未安装**（`ANDROID_HOME` 为空） |
| 仓库 | 公开、**空仓库**，默认分支待首次推送确定 |

结论：**本机只能编辑文件与提交，不能编译 APK**。所有构建必须在 GitHub Actions 完成。

### 9.2 CI 方案

| 项 | 决策 |
|---|---|
| Runner | `ubuntu-latest` |
| JDK | Temurin 17 |
| Android SDK | `android-actions/setup-android` 或 runner 自带 |
| 构建命令 | `./gradlew :app:assembleDebug --stacktrace` |
| 产物 | `actions/upload-artifact` → `ruxi-debug-apk`（保留 30 天） |
| 缓存 | `gradle/actions/setup-gradle` 缓存依赖 |
| 单元测试 | `./gradlew testDebugUnitTest`，失败即阻断 |
| 后端 | 独立 workflow：`./gradlew :server:build` + Docker 镜像（可选推 ghcr.io） |

### 9.3 签名（无证书的处理）

- **不使用 release 签名**（你无证书，也不需要上架）。
- 但 `debug` 签名每次 CI 运行都会生成新 keystore，导致**新 APK 无法覆盖安装**。
- 解决：仓库内提交一个固定的 `keystore/debug.keystore`（标准 debug 别名 `androiddebugkey` / 密码 `android`），CI 与本地共用。**debug keystore 不含敏感信息**，可公开。
- 若你以后要 release 签名：用 `keytool` 生成，Base64 存 GitHub Secrets，CI 解码后签名；私钥永不进仓库。

### 9.4 首次推送

仓库为空，需要：
```bash
git init
git remote add origin https://github.com/1wu-davy-2/ruxi-android.git
git add .
git commit -m "chore: bootstrap"
git branch -M main
git push -u origin main
```
推送需要 PAT（或 SSH key）。**我没有你的凭据，这一步需要你执行或提供授权方式**。

### 9.5 风险

| 风险 | 等级 | 缓解 |
|---|---|---|
| CI 首次构建耗时长（下载 SDK/依赖） | 中 | 缓存 + 只跑必要 task |
| 无本地编译 → 反馈慢 | 高 | 模块化 + 纯函数单测（PromptAssembler、TokenEstimator、SafetyGuard 均可 JVM 测试） |
| debug keystore 丢失 → 无法覆盖安装 | 低 | 提交到仓库（公开无风险） |
| Gradle/AGP/Kotlin 版本不兼容 | 中 | 用版本目录（libs.versions.toml）锁定；CI 即验证 |

---

## 10. 模块拆分清单

### 10.1 Android

| 模块 | 职责 | 依赖 | 优先级 |
|---|---|---|---|
| `:app` | Application、导航、DI、全局错误处理 | 全部 feature | P0 |
| `:core:common` | Result、错误类型、时间/JSON 工具、结构化日志 | — | P0 |
| `:core:security` | Keystore、DEK、DataStore 密文、日志脱敏 | common | P0 |
| `:core:database` | Room 实体/DAO/迁移、事务 | common | P0 |
| `:core:network` | OkHttp、LlmGateway、SSE、AuthApi、SyncApi | common, security | P0 |
| `:core:domain` | 领域模型、用例、PromptAssembler、TokenEstimator | common, database | P0 |
| `:core:ui` | 主题、通用组件、Markdown 渲染 | common | P1 |
| `:feature:auth` | 注册/登录/验证码/年龄门禁 UI | domain, network | P0 |
| `:feature:settings` | Endpoint 配置、连接测试、预算阈值 | domain, network | P0 |
| `:feature:roles` | 角色卡/场景卡/世界书编辑 | domain | P0 |
| `:feature:chat` | 对话页、流式、引用、压缩胶囊 | domain, ui | P0 |
| `:feature:memory` | 摘要、facts 管理 | domain | P1 |
| `:feature:backup` | 同步状态、手动同步、冲突提示 | domain, network | P1 |
| `:feature:safety` | 隐私锁、安全词设置、举报导出 | domain | P0 |
| `:miniagent` | 压缩、抽取、漂移评测（纯 Kotlin，可 JVM 测） | domain | P0 |

### 10.2 Cloud

| 模块 | 职责 |
|---|---|
| `server:api` | Ktor 路由、鉴权、错误映射、请求 ID |
| `server:domain` | 用例：注册、发码、同步、对账 |
| `server:data` | MariaDB（HikariCP + Flyway）、Redis、仓储实现 |
| `server:infra` | JWT、SMTP、加密（信封）、限流 |
| `deploy` | Dockerfile、docker-compose、Caddy（TLS） |

---

## 11. MVP 范围（冻结）

### 11.1 本版做

- [x] 设置页配置 Provider / Base URL / API Key / Model，连接测试，零改码切换
- [x] 角色卡 CRUD（人物核心、语气、底线、安全词、示例对话）
- [x] 单角色单会话，流式输出，停止生成，重新生成
- [x] Prompt 八段式组装 + `[引用]` 上一句
- [x] 三档压缩阈值 + 摘要 + UI 胶囊 + 记忆条目
- [x] 本地 Room 全量可用（离线读写）
- [x] 注册/登录（用户名 + 手机 + 邮箱 + 验证码），18+ 门禁前置
- [x] 每日增量同步 + 每周对账 + 手动同步
- [x] 安全词短路、底线每轮注入、隐私锁
- [x] GitHub Actions 出 debug APK

### 11.2 本版不做

- [ ] 多角色群聊 / 角色市场 / 分享
- [ ] 语音、图片、TTS/STT
- [ ] 本地模型（GGUF / llama.cpp）
- [ ] Anthropic / Google 原生协议
- [ ] 短信验证码（手机号仅收集）
- [ ] 实名/人脸核验
- [ ] Web 端 / 桌面端
- [ ] 在线举报后台、云端黑名单
- [ ] 支付/订阅
- [ ] 真 E2E 加密（改用信封加密，见 7.4）
- [ ] release 签名与上架

---

## 12. 验收标准映射（对应你最初的 5 条）

| 你的验收问题 | 设计上的回答 | 验证方式 |
|---|---|---|
| 不改码换 Base URL 并生效 | `endpoint_profiles` 运行期读取 + 拦截器注入 | 设置页改 URL → 连接测试 → 发一条消息 |
| 到阈值触发压缩且用户收到提示 | 三档阈值 + UI 胶囊 + 模型侧 `<前情提要>` | 造 40 轮对话，观察胶囊与摘要落库 |
| 底线/安全词每轮注入 | `boundaries` 转 `constant` 世界书；`SafetyGuard` 前置 | 抓 prompt 快照（脱敏）核对 |
| 备份加密；离线仍可用 | 信封加密入库；本地 Room 为源 | 断网读写；查库确认 `ciphertext` 非明文 |
| 密钥不出现在 Logcat/崩溃/Git | Keystore + 脱敏 + CI 扫描 | `adb logcat` 抓包 + CI secret scan |

---

## 13. 决策 → 来源映射（硬性规则）

| 决策 | 关键依据 |
|---|---|
| 端侧 Room 3.x | R-A6（官方推荐 Room 而非裸 SQLite）、R-A7（Room 3 仅 KSP/协程） |
| 端侧不用 MariaDB | R-A1（C/S 架构）、R-A4（Termux 非生产）、R-A5（内嵌可行但代价高） |
| 云端 MariaDB | R-A1 |
| Base URL 数据驱动 | R-B1（LianYu 四元组）、R-B2（Agora per-provider override） |
| 应用拦截器注入鉴权 | R-B5（应用拦截器只执行一次） |
| 放弃 EncryptedSharedPreferences | R-B6（官方 deprecated）、R-B7（2025-04-09 起废弃） |
| 明文 HTTP 取舍 | R-B9（API 28 默认禁明文、NSC 静态） |
| 不引入 ADK | R-C1/C2（需自写模型适配）、R-C3（示例非合规设计） |
| 压缩策略 | R-D1（1M 上下文 + 缓存价差 50 倍）、R-C2（ADK compaction）、R-C4（MemGPT） |
| 世界书注入 | R-E2（关键词/常驻/预算/插入顺序） |
| 角色卡字段 | R-E1（V2 字段、post_history 权重、extensions 不可丢） |
| 停止序列 | R-E3（NovelAI Chat Format） |
| 同步触发 | R-C5/C6（15 分钟最小间隔、Doze 延后） |
| 排除系统备份 | R-F1/F2（allowBackup 默认 true、dataExtractionRules） |

---

## 14. 新增待确认（进入阶段三前）

| 编号 | 问题 | 我的建议 |
|---|---|---|
| N1 | 后端托管在哪？（VPS / 云服务器 / 家里的机器 + 内网穿透） | 一台 2C2G 的云服务器 + Docker Compose |
| N2 | 域名与 TLS 有没有？ | 有域名用 Caddy 自动证书；没有就先用 IP + 自签（仅自用） |
| N3 | 邮箱发信用哪个账号？ | QQ/163 授权码（最快），或企业邮（送达率高） |
| N4 | 手机号要不要真发短信？ | MVP 不发，仅收集；后续接阿里云/腾讯云短信 |
| N5 | 包名用 `com.ruxi.app` 可以吗？ | 可以就定这个，后面不能改 |
| N6 | 云端消息接受「服务端可解密」的信封加密吗？（真 E2E 需要加口令） | 接受信封加密 |
| N7 | GitHub 推送凭据怎么给？ | 你本地执行 `git push`，或提供 PAT（不要发在聊天里，配置成环境变量） |
| N8 | minSdk 定 26（Android 8.0）可以吗？ | 可以，覆盖绝大多数设备且 Keystore 能力完整 |

---

## 15. 进入阶段三的启动顺序

按你的建议顺序，但把「认证」提前（没有账号就无法验证同步）：

1. `core-network`（Endpoint + Key 存储 + 流式）
2. `core-database` + Room/SQLCipher POC
3. `feature-auth` + `server:auth`（注册/发码/18+ 门禁）
4. `feature-roles`
5. `feature-chat` + `miniagent`（Prompt 组装 + 压缩 + 引用）
6. `feature-backup` + `server:sync`
7. `feature-safety`
8. CI 全链路打通（每步都跑，不是最后才做）

每个模块开始前，我会先给你**文件清单 + 每个文件的职责**，你确认后我再写代码。

---

## 16. 阶段二确认结果（2026-12-03 17:16）

| 编号 | 你的决定 | 落地方式 |
|---|---|---|
| N1 | 腾讯云云服务器 | 后端用 Docker Compose 部署：Ktor + MariaDB + Redis + Caddy |
| N2 | 用云服务器 IP，不买域名 | TLS 方案见 16.1；App 端 Base URL 走 `https://<IP>` 或内网 `http://<IP>:8080` |
| N3 | 邮箱配置先留占位符 | `SMTP_HOST/PORT/USER/PASS/FROM` 全部走环境变量，代码里只读不写；缺失时启动失败并给出明确提示 |
| N4 | 无短信，仅邮箱验证 | 手机号必填但不发短信，`phone_verified_at` 恒为 null，UI 标注「未验证」 |
| N5 | 包名 `com.ruxi.app` | 已写入 `app/build.gradle.kts`，后续不再变更 |
| N6 | **传输加密，数据库明文存储，管理员可审查/封号** | **取消信封加密**，消息正文以明文列存 MariaDB；TLS 只保护传输链路；管理端提供按用户检索与封禁 |
| N7 | 使用本机 SSH key | CI 不需要部署密钥；本机 `git push` 走 SSH（`git@github.com:1wu-davy-2/ruxi-android.git`） |

> **N6 的影响必须说清楚**：数据库明文存储意味着「拖库 = 全部聊天内容泄露」，且运维/云厂商在磁盘层面可见。补偿控制只能做到：① 传输强制 TLS；② 数据库账号最小权限、只监听内网；③ 备份文件加密；④ 管理端审查操作留审计日志；⑤ 封号即撤销全部 refresh token。这是你的选择，我不再按 E2E 设计。

### 16.1 无域名下的 TLS 取舍

| 方案 | 可行性 | 说明 |
|---|---|---|
| `https://<IP>` + 自签证书 | 可行但麻烦 | Android 需把自签 CA 打进 `network_security_config`，证书轮换就要发新版 APK |
| `https://<IP>.sslip.io` + Let's Encrypt | **推荐** | sslip.io 把 IP 编进域名，Caddy 可自动签发证书，无需买域名 |
| `http://<IP>:8080` | 仅内网/临时 | 与「传输加密」冲突，只作为调试回退 |

### 16.2 本阶段已落地的代码（阶段三 · 模块一）

| 文件 | 职责 |
|---|---|
| `settings.gradle.kts` / `build.gradle.kts` / `gradle/libs.versions.toml` | 版本目录与模块注册 |
| `.github/workflows/android.yml` | CI：单测 → assembleDebug → 上传 APK |
| `app/build.gradle.kts` | 包名 `com.ruxi.app`、minSdk 26、targetSdk 35、Compose |
| `app/src/main/AndroidManifest.xml` | INTERNET、`allowBackup=false`、明文策略 |
| `app/src/main/res/xml/network_security_config.xml` | 允许用户自填 http 中转站；系统/用户证书信任 |
| `app/.../RuxiApp.kt` | Application + 手写 DI 容器 |
| `app/.../MainActivity.kt` | 入口，edge-to-edge |
| `app/.../ui/theme/Theme.kt` | 深色「墨 + 玫瑰 + 琥珀」配色 |
| `app/.../ui/NetworkCheckScreen.kt` | 接入点自检页（渐变背景、卡片、流式输出） |
| `app/.../ui/NetworkCheckViewModel.kt` | 保存 → 探测 → 流式测试 |
| `core/network/.../LlmGateway.kt` | 网关接口 + 流事件 + 探测结果 |
| `core/network/.../openai/OpenAiCompatibleClient.kt` | OpenAI 兼容实现、SSE、错误映射、候选 URL 回退 |
| `core/network/.../sse/SseParser.kt` | 纯 Kotlin 增量 SSE 解析（可单测） |
| `core/network/.../error/*` | 类型化异常 + HTTP 状态映射 |
| `core/network/.../security/SecretStore.kt` | AndroidKeyStore + DataStore 加密存 Key |
| `core/network/.../endpoint/*` | 接入点持久化、URL 归一化 |
| `core/network/src/test/.../SseParserTest.kt` | 7 个 SSE 边界用例 |

### 16.3 已知待办（模块二之前处理）

1. **固定 debug 签名**：当前 CI 每次生成新 debug keystore，升级安装需先卸载。下一轮提交固定 `keystore/debug.keystore`。
2. ~~**CI 首次构建验证**~~：已跑通（run #5，2m38s，产物 `ruxi-debug-apk` 9.86 MB，sha256 `85cebc…`）。过程中修掉三处问题：`setup-android` action 在当前 runner 失败、SSE 的 CRLF 行边界、`:app` 编译类路径缺少 `Json`/OkHttp。版本组合 AGP 8.7.3 / Kotlin 2.0.21 / Compose BOM 2024.12.01 / Gradle 8.9 已验证可用。
3. **推送**：已用本机 SSH key 推送 `main`（身份 `1wu-davy-2`）。
4. **失败日志通道**：CI 失败时会把构建日志推到 `ci-log` 分支，便于在无本地 SDK 的情况下定位编译错误；稳定后可移除。

### 16.4 云端库落地结果（2026-12-03 17:5x）

| 项 | 实际值 |
|---|---|
| 服务端 | MariaDB **11.4.12** |
| 库名 | `ruxi`（原默认 `latin1`，已改为 `utf8mb4` / `utf8mb4_unicode_ci`） |
| 表 | 17 张（16 业务表 + `schema_migrations`） |
| 外键 | 20 个，全部 InnoDB |
| 迁移方式 | `server/db/migrate.py`：按 `V<num>__name.sql` 顺序执行，sha256 校验和防漂移 |
| 管理员 | `admin` / `SUPER_ADMIN` / `must_change_password=1`，PBKDF2-HMAC-SHA256（600k 轮） |
| 验证 | 中文写入回读正常；事务回滚后无残留；所有表 `utf8mb4` |

**未做**：未创建只读/读写分离的运行时账号（当前 `ruxi` 对 `ruxi.*` 有 ALL PRIVILEGES，含 DROP）。建议后续用 root 建 `ruxi_app`（仅 SELECT/INSERT/UPDATE/DELETE）供服务运行，迁移用高权账号。

### 16.5 v0.1 交付结果（2026-12-03 18:15）

| 项 | 结果 |
|---|---|
| 范围 | 年龄门禁、角色卡 CRUD、流式对话、引用、安全词短路、中转入配置、本地 Room |
| 构建 | GitHub Actions run #9 成功，2m12s，`ruxi-debug-apk` **10.2 MB** |
| 数据库 | 管理员已按要求重置为 `admin` / `admin123`（弱口令，仅自用；`must_change_password=1`） |
| 未接服务端 | v0.1 不依赖云端，登录/同步留到 v0.2；服务器尚未部署，APK 先本地可用 |

**与原设计的偏差（需记录在案）**：

1. **Room 用 2.7.1 + KAPT，而非 3.x + KSP**。原因：本地无法编译，KAPT 不引入额外版本坐标，降低首次跑通风险；Room 2.7 与 3.0 API 基本一致，后续可迁移。
2. **SQLCipher 未接入**。v0.1 数据库为明文 SQLite，依赖设备沙箱与 `allowBackup=false`；整库加密留到 POC 通过后。
3. **场景卡 / 世界书 / 摘要 / 记忆未实现**。Prompt 组装目前是 system（角色 + 底线 + 安全词 + 示例）→ 最近 20 条 → 本轮输入，八段式中的 3/4/5 段留空。
4. **签名未固定**。CI 每次重新生成 debug keystore，覆盖安装需先卸载。
5. **服务端代码尚未开始**。`server/db` 只有迁移与管理员脚本，Ktor 服务在 v0.2。

**v0.1 已验证**：Room/KAPT 编译通过；`:app` 与 `:core:network` 编译通过；SSE 单测 8 项全过；APK 产出。**未验证**：真机运行、真实中转站流式、安全词交互（无设备/无 Key）。
