# RESEARCH-ruxi.md

> 项目：ruxi-android ｜ 显示名「入戏」
> 阶段：**阶段一 · 调研**（本文件不含任何生产代码）
> 实读日期：**2026-12-03**（下列所有 URL 均为当日实际访问；读取方式见附录 A）
> 状态：待你确认第 8 节的拍板清单后，才进入阶段二（TECH-DESIGN-ruxi.md）

---

## 0. 一页结论

| 维度 | 核心结论 | 证据强度 | 是否有阻塞项 |
|---|---|---|---|
| MeariDB | 公开检索不到名为 MeariDB 的数据库产品。最可能是 **MariaDB 的笔误/变体**；MariaDB 是 C/S 架构服务端 RDBMS，**不适合**作为 Android 端本地库 | 已证实（检索无果） | **是**，需你确认 |
| 自定义 Base URL | LianYu 与 Agora 都用「Provider + Base URL + API Key + Model」四元组实现零改码换站；Agora 明确支持 **per-provider base URL override** 与无限自定义端点 | 已证实 | 否 |
| 微型 Agent | Google ADK for Kotlin 1.0 已支持 Android（@Tool/KSP、上下文压缩、HITL、Room 持久化），但对「BYOK 中转站」需自写模型适配层，MVP 直接全量采用偏重 | 已证实 + 推断 | 否 |
| 上下文压缩 | DeepSeek 官方 `deepseek-flash` 为 **1M 上下文 / 最大输出 384K**，且缓存命中价约为未命中的 **1/50**；压缩策略必须做，且要保护前缀稳定性 | 已证实 | 否 |
| 人物一致性 | Character Card V2 的 `post_history_instructions` 明确「放在历史之后权重更强」；NovelAI Chat Format 用「说话人前缀 + 停止序列」防止模型替你说话 | 已证实 | 否 |
| 本地优先 + 备份 | WorkManager 周期任务最小 15 分钟且受 Doze/约束影响；Android 自动备份默认开启且几乎备份全部应用数据，**必须显式排除** | 已证实 | 否 |
| 合规/分发 | Google Play「AI 生成内容」政策明确禁止 **「主要以性取悦为目的的生成式 AI 应用」** | 已证实 | **是**，需你确认 |

### 0.1 五个必须先拍板的事

1. **MeariDB 到底是什么**（第 1 节）——这决定阶段二整张数据层设计图。
2. **分发渠道**（第 7 节）——按 Play 现行政策，「入戏」这种定位基本无法上架 Google Play；这会影响包名、支付、更新机制、年龄门禁强度。
3. **云端后端本期做不做**——你最后一句要求「后端 + 前端 + 数据库的全栈应用」，但长文任务书里云端只承担「定时备份」。两者工作量差 3 倍以上（第 6.4 节）。
4. **年龄门禁强度**——自声明 18+ / 设备锁 / 实名认证，三档的合规成本与转化率完全不同（第 6.6 节）。
5. **备份密钥模型**——用户口令派生（可跨设备恢复，但忘密码即丢数据）vs 设备 Keystore 包裹（体验好，但换机不可恢复）（第 6.5 节）。

---

## 1. MeariDB 确认

### 1.1 结论

**在公开可检索范围内，不存在名为 "MeariDB" 的数据库产品。** 以 `MeariDB`、`"MeariDB" Android embedded database`、`MiriDB`、`Meari software` 等关键词检索，返回结果只有三类无关对象：

- **MariaDB**——MySQL 的分支，C/S 架构关系型数据库（来源 A1、A2）；
- **Grafana Mimir**——水平扩展的时序库，别名 MimirDB（来源 A3）；
- **MiriDB**——一个时序数据库，与 Android 本地存储无关（检索未命中有效中文资料）。

因此有三种可能，需要你确认是哪一种：

| 可能 | 判断 | 依据 |
|---|---|---|
| **A. MariaDB 的笔误/变体**（可能性最高） | MariaDB 是服务端数据库，Android 端只能通过 Termux 跑（非生产）或把原生库编进 APK（非主流） | A1、A2、A4 |
| B. 你方内部/私有项目的代号 | 公开渠道不可验证，需要你提供仓库或文档 | — |
| C. 某个新近发布、尚未被索引的嵌入式库 | 无法证实，也不建议在无法评估维护活跃度时选型 | — |

### 1.2 关键事实与来源

- MariaDB Server 是「通用开源关系数据库管理系统」，与 MySQL 高度兼容，主流部署形态是**独立服务进程 + 客户端连接**（来源 A1）。
- MariaDB 在 Android 上没有官方嵌入方案。可行路径只有两条：
  - **Termux 内安装 `mariadb` 包**，需要 `mysqld` 常驻、端口监听、手动初始化数据目录；资料本身也把它定位为「开发测试/非生产」（来源 A4）。
  - **把 MariaDB 原生编译进 APK**：Google Play 上确有应用（MySQL Viewer）宣称「内置原生编译的本地 MariaDB 服务器」，说明技术可行（来源 A5）。但这意味着自己维护交叉编译、so 体积、进程保活、Doze 下被杀的恢复逻辑。
- Google 官方明确建议用 Room 而不是直接裸用 SQLite API，理由是**编译期 SQL 校验、注解减少样板、迁移路径简化**（来源 A6）。Room 3.x 只生成 Kotlin 代码、只支持 KSP、DAO 必须是 `suspend` 或返回 `Flow`（来源 A7）。
- ObjectBox 是嵌入式对象库，宣称 ACID、自动 schema 迁移、比 SQLite 快，并提供商业 Data Sync（来源 A8）。但官网页面**未提及内建静态加密**，若选它需另行确认加密与合规能力。

### 1.3 替代方案对比（针对本项目）

| 方案 | 适配度 | 优点 | 风险/代价 |
|---|---|---|---|
| **Room 3.x + SQLite**（推荐） | ★★★★★ | 官方维护、编译期校验、迁移可控、FTS 支持、生态最全 | 需自己加 SQLCipher 做静态加密 |
| Room + **SQLCipher** | ★★★★☆ | 整库加密，文件被拖走也打不开 | Room 3.x 与 SQLCipher 的 `SupportOpenHelperFactory` 兼容性**待 POC 验证**；加密后索引/查询有性能损耗 |
| ObjectBox | ★★★☆☆ | 快、无 SQL、自动迁移、自带 Sync | 闭源核心、加密能力需确认、团队学习成本、与 Compose/协程生态不如 Room 主流 |
| MariaDB（Termux/内嵌） | ★☆☆☆☆ | 复用 SQL 技能 | 进程模型与 Android 生命周期冲突、包体大、被系统杀、无法保证冷启动可用 |
| MariaDB/PostgreSQL（**云端**） | ★★★★☆ | 备份元数据、账号、设备表最适合关系型 | 与端侧选型是两件事，不要混为一谈 |

### 1.4 对本项目的适用性

「入戏」的核心数据是**消息流 + 角色卡 + 场景卡 + 摘要/记忆 + 备份元数据**，典型特征是：单机写入密集、按会话顺序读、需要全文检索、需要事务保证「用户消息 + 助手消息 + 摘要游标」原子落库。这是 Room 的主场，不是 MariaDB 的。

我的建议是：**端侧 Room 3.x（SQLite）+ SQLCipher；云端若需要关系库，用 PostgreSQL 或 MariaDB 都可以，但那是备份服务的库，不是 App 的库。**

### 1.5 开放问题

- **Q1**：MeariDB 是 MariaDB 的笔误吗？如果是，你原本想把它放在**端侧**还是**云端**？
- **Q2**：如果它就是「必须用 MariaDB」，是硬性技术约束（例如已有运维体系/团队技能），还是可以替换？
- **Q3**：端侧是否接受 SQLCipher 带来的约 5%–15% 读写损耗（需实测）以换取整库加密？

---

## 2. Android 端自定义 Base URL 中转站接入

### 2.1 LianYu-app 实读

LianYu（恋语）是面向 Android 的 AI 陪伴应用开源框架，技术栈 Kotlin + Compose + Room + WorkManager（来源 B1）。它的 API 配置中心字段是：

| 字段 | 作用 |
|---|---|
| Provider | OpenAI / Claude / Gemini / DeepSeek / DashScope / Kimi / OpenRouter / Groq / SiliconFlow / 讯飞星火 / **Custom** |
| **Base URL** | API 服务地址 |
| **API Key** | 用户自己的密钥 |
| Model | 模型名 |
| Format Hint | 自定义接口格式提示 |
| Temperature / Max Tokens | 生成参数 |

自定义网关的用法就是 `Provider: Custom` + `Base URL: https://your-domain.example/v1/` + `Model: your-model-name`（来源 B1）。

值得直接借鉴的架构：`:core:network` 做「AI 服务网关 + Provider 适配」，`:core:database` 用 Room，`:feature:backup` 独立成模块（来源 B1）。

**必须警惕的一点**：LianYu 的 `core:security` 在开源版里是 **no-op 兼容 stub**，README 明确写「不代表生产安全方案」（来源 B1）。**不要照抄它的密钥存储。**

### 2.2 Agora 实读

Agora 是 BYOK 的 Android LLM 客户端，README 原文列出的能力（来源 B2、B3）：

- 「8 built-in providers … **plus unlimited custom endpoints**」；
- 「**Unlimited custom providers with arbitrary base URLs and API keys**」；
- 「**Multiple API keys per provider with named aliases** for easy rotation」；
- 「**Per-provider base URL override for proxies and self-hosted endpoints**」；
- 自定义端点可选 **OpenAI-compatible / Anthropic / Google** 三种协议；
- 「Everything lives locally in a **Room** database」；
- 「Context window management with **real-time token counting and sliding window**」；
- 「**Auto Backup** — periodic **WorkManager**-based backup with configurable period, categories, and retention」。

这几乎就是「入戏」网络层 + 备份层的现成参照物。它还暴露了一个反面教材：`.agora` 导出包会把 **API keys 一起打包**，而第三方评测提醒「导出的密钥可能未加密」（来源 B4）。我们的备份/导出必须默认剔除密钥，或对密钥单独加密。

### 2.3 网络层设计结论（零改码换站）

核心是**把「请求地址」从编译期常量变成运行期数据**。

```
EndpointProfile（Room 表，可多行）
  id / name
  providerType: OPENAI_COMPATIBLE | DEEPSEEK | CUSTOM
  baseUrl: String            // 用户可编辑，支持 /v1 后缀自动归一
  apiKeyRef: String          // 指向 Keystore 别名，不存明文
  model: String
  protocol: OPENAI_CHAT | ANTHROPIC | GOOGLE
  extraHeaders: JSON         // 中转站常见的自定义头
  timeouts / maxContext / maxOutput / temperature
  isDefault / createdAt / lastTestedAt / lastTestOk
```

请求路径：

1. `ChatRepository` 只依赖 `LlmGateway` 接口，不感知 URL；
2. `LlmGateway` 按 `providerType` 选 `RequestMapper`（OpenAI 兼容 / DeepSeek 原生 / 自定义）；
3. 真正的 URL 由 `EndpointResolver` 在**每次请求前**从 `EndpointProfile` 读取；
4. OkHttp 的 **应用拦截器**负责统一注入 `Authorization`、`User-Agent`、自定义头——官方文档说明应用拦截器「只被调用一次、拿到的是应用层最初请求」，适合做鉴权与日志脱敏；网络拦截器会因重定向/重试多次执行，不适合放密钥注入（来源 B5）；
5. 流式响应用 `text/event-stream` 逐行解析 `data:`，遇到 `[DONE]` 结束；解析层要容忍中转站返回非标准 chunk。

> 设计要点：**Base URL 必须是「每个 EndpointProfile 一份」而不是全局一份**。Agora 的 per-provider override 就是这么做的（来源 B2），这样用户可以在「官方 DeepSeek」和「某中转站」之间来回切而互不污染。

### 2.4 API Key 安全存储（这里有个重要变更）

你任务书里写的是「EncryptedSharedPreferences / Keystore」。调研发现：**`EncryptedSharedPreferences` 已被 Google 标记为废弃**。

- 官方 API 参考页对 `EncryptedSharedPreferences`、`EncryptedFile`、`MasterKey` 全部标注 deprecated，并给出替代建议：`SharedPreferences` / `java.io.File` / **直接用 `javax.crypto.KeyGenerator` + AndroidKeyStore**（来源 B6）。
- 第三方库文档进一步指出：自 Jetpack Security **1.1.0-alpha07（2025-04-09）** 起废弃，且 Google 确认 security-crypto 不会再有后续版本（来源 B7）。

**推荐实现**：

```
AndroidKeyStore 生成不可导出的 AES-256-GCM 密钥（setUserAuthenticationRequired 可选）
        ↓ 包裹
随机生成的 DEK（每个环境一个）
        ↓ 加密
API Key 密文 → DataStore（Preferences）
        ↓
运行时解密进内存，只在构造 Authorization 头时使用
```

- DataStore 官方定位是「用协程 + Flow 异步、一致、事务地存数据」，并建议从 SharedPreferences 迁移（来源 B8）。
- 日志层必须做 **header 脱敏**：`Authorization`、`x-api-key`、`api-key` 一律打码；崩溃上报前过滤。
- **禁止**把 Key 放进 URL query（会进 access log、Referer、崩溃堆栈）。

### 2.5 一个容易被忽略的硬约束：明文 HTTP

用户填的中转站很可能是 `http://192.168.x.x:3000/v1` 这种局域网地址。但：

- Android 9（API 28）起**默认禁止明文流量**（来源 B9）；
- `network_security_config.xml` 是**编译期静态 XML**，**无法在运行时为用户新填的任意域名追加白名单**；
- 想允许任意 `http://`，只能在 `base-config` 里开 `cleartextTrafficPermitted="true"`（全局放开），或者要求用户必须用 HTTPS。

三种取舍（阶段二需拍板）：

| 方案 | 体验 | 安全 |
|---|---|---|
| 发布版只允许 HTTPS，HTTP 直接拒绝并提示 | 差（自建 Ollama/LAN 网关用不了） | 最好 |
| 全局允许明文，但 App 层对非私有网段强制 HTTPS + 显式风险弹窗 | 好 | 中（仍有 MITM 面） |
| 仅 debug 构建允许明文 | 开发友好 | 发布版仍不可用 |

### 2.6 对本项目的适用性

LianYu 和 Agora 已经证明「Provider + Base URL + Key + Model」这套抽象在 Android 上可落地，且都选择了 Room 作为本地库。我们可以直接复用这个信息架构，但**安全层要自己重做**（LianYu 是 stub，Agora 的导出包含密钥）。

### 2.7 开放问题

- **Q4**：是否允许用户填 `http://` 的中转站？如果允许，接受第 2.5 节的哪种取舍？
- **Q5**：是否需要「同一 Provider 多套 Key + 命名别名 + 一键轮换」（Agora 的能力）？MVP 是否只保留单 Key？
- **Q6**：是否需要 Anthropic / Google 原生协议，还是 MVP 只做 OpenAI-compatible + DeepSeek？

---

## 3. 微型 Agent 在 Android 端的落地方案

### 3.1 Google ADK 的实际能力边界

ADK for Android 官方文档给出的接入方式是：Gradle 引入 `com.google.adk:google-adk-kotlin-core-android`，KSP 处理 `@Tool` / `@Param`，`InMemoryRunner` 在协程里跑 Agent（来源 C1）。ADK for Kotlin 1.0 的发布说明补全了这些能力（来源 C2）：

- 分层多 Agent、**上下文压缩（context compaction）**、多轮会话；
- **Human-in-the-loop 确认流程**（暂停 → 等用户批准 → 恢复）；
- 会话可恢复（serialize/restore），Room + AppSearch 做持久会话与索引记忆；
- Kotlin Multiplatform 内核，**不绑定模型后端/会话存储/记忆系统**；
- 端侧可用 LiteRT-LM、ML Kit（beta），混合云可用 Firebase AI Logic。

但要看清两点：

1. 官方示例的 `LlmAgent` 用的是 `Gemini(...)` 模型对象。要用「用户自定义 Base URL 的 OpenAI 兼容中转站」，**需要自己写 Model 适配层**，这不是开箱即用的。
2. 官方明确提醒示例「仅为演示，并非为满足合规要求而设计」——Room 持久化不等于保留策略，确认按钮不等于授权与审计（来源 C2 的解读、C3）。

### 3.2 MemGPT 的启发：虚拟上下文

MemGPT 的核心是「虚拟上下文管理」：把上下文分成**主上下文（在窗口内）**与**外部上下文（在窗口外）**，通过数据在快/慢存储之间搬运，制造「上下文无限」的错觉；并用中断（interrupts）在模型与用户之间切换控制流（来源 C4）。

对移动端的直接映射：

| MemGPT 概念 | 「入戏」的落地 |
|---|---|
| Main context | 当前请求的 prompt（角色卡 + 摘要 + 最近 N 轮） |
| External context | Room 里的全量消息、记忆条目、世界书 |
| Paging | 摘要游标 + 按需检索（FTS / 关键词） |
| Self-editing memory | 压缩时抽取 `MemoryFact`（关系、承诺、底线、偏好） |
| Interrupts | 安全词短路、用户手动「记住这条」 |

### 3.3 移动端真实约束

- **后台限制**：WorkManager 周期任务最小间隔 15 分钟，且 Doze / standby bucket 会延后；有约束时「即使周期到了也不跑」（来源 C5、C6）。所以压缩、摘要、备份都**不能假设「一定会按时跑」**，必须支持「下次打开 App 补跑」。
- **网络不稳定**：流式响应要能断点续传式重试；4xx 不重试、5xx 指数退避、超时可取消。
- **电量与 token 成本**：任何「每轮多调一次模型」的设计都要先算钱（见 4.3）。

### 3.4 建议的 Agent 边界（不是全量 ADK）

MVP 不做「自主 Agent」，做一个**薄 Agent 循环**，职责收敛为 4 件事：

1. **组装 prompt**（角色卡 + 世界书 + 摘要 + 最近 N 轮 + 引用块）；
2. **判断是否需要压缩**（纯本地计数，不调模型）；
3. **触发压缩/记忆抽取**（调模型，异步、可取消、失败可重试）；
4. **安全词短路**（纯本地规则，先于任何网络请求）。

工具白名单（本地函数，全部无网络副作用）：

| 工具 | 输入 | 输出 | 是否可被模型调用 |
|---|---|---|---|
| `get_role_card` | roleId | 角色卡 | 是（只读） |
| `search_world_book` | keywords | 命中条目 | 是（只读） |
| `recall_memory` | query | 记忆条目 | 是（只读） |
| `save_memory` | fact | 成功/失败 | 是（需 HITL 确认） |
| `compress_context` | conversationId | 新摘要 | **否**（系统调度） |
| `check_safety` | text | safe/blocked | **否**（本地硬短路） |

权限模型：**读写分离 + 写入需确认**。模型只能读，写入（记忆、角色卡修改）必须走 HITL 确认——这正是 ADK 的 confirmation flow 的用法（来源 C2）。

### 3.5 开放问题

- **Q7**：MVP 是否引入 ADK？我的倾向是**不引入**，只借它的模式（typed tools + HITL + 可恢复会话），因为自写模型适配层的成本可能高于收益。你是否接受？
- **Q8**：`save_memory` 是否需要用户逐条确认，还是「自动写入 + 可在记忆页撤销」？

---

## 4. 上下文压缩提醒机制

### 4.1 DeepSeek 官方事实（必须以此为准）

来源 D1（官方定价页，2026-12-03 实读）：

| 项 | `deepseek-flash`（DeepSeek-V4.1-Flash-1017） |
|---|---|
| 上下文长度 | **1M** |
| 最大输出 | **384K**（页面标注 MAXIMUM: 384K） |
| 输入（缓存命中，off-peak） | $0.003 / 1M tokens |
| 输入（缓存未命中，off-peak） | $0.15 / 1M tokens |
| 输出（off-peak） | $0.6 / 1M tokens |
| 峰值价 | 上述价格 **×2**（峰值时段 01:00–04:00、06:00–10:00 UTC 工作日） |
| 并发上限 | 2500 |

两个直接推论：

1. **缓存命中价是未命中的 1/50**（0.003 vs 0.15）。这意味着 prompt 的**前缀必须稳定**：系统指令、角色卡、场景卡、摘要的顺序不要每轮变；只在尾部追加新消息，才能持续吃到缓存。
2. **1M 上下文 ≠ 应该用满**。按 off-peak 未命中价估算（汇率按 7.1，仅作量级参考）：

| 每轮输入 | 每轮成本（约） | 100 轮/天（约） |
|---|---|---|
| 30K tokens | $0.0050 ≈ ¥0.036 | ¥3.6/天 ≈ ¥108/月 |
| 200K tokens | $0.0305 ≈ ¥0.217 | ¥21.7/天 ≈ ¥650/月 |
| 200K tokens（全缓存命中） | $0.0011 ≈ ¥0.008 | ¥0.8/天 ≈ ¥24/月 |

> 结论：**压缩不是为了「塞得下」，是为了「付得起」和「答得准」**。长上下文还会稀释角色卡约束，导致人设漂移。

### 4.2 「中转站被限制到 200K」目前无法证实

你的判断在工程上完全合理（中转站常做截断、限流、静默丢历史），但**官方文档没有这个说法**，也没有可引用的第三方实测。因此设计上不能假设「一定是 200K」，而应做成**能力探测 + 用户可配**：

- `EndpointProfile.maxContext` 默认值按 provider 预设（DeepSeek 官方 1,000,000；Custom 默认 32,768）；
- 首次配置时发一个极小请求探测；若返回 400/413 且错误信息含 context/length，自动下调并提示；
- 设置页允许用户手填「我的中转站上限」。

### 4.3 压缩方案（可落地）

先定义预算：

```
B = min(model.maxContext, endpoint.maxContext, user.costCapContext)
    - maxOutputTokens
    - safetyMargin(2K)
```

三级阈值（全部写进配置，不落魔法数字）：

| 级别 | 触发条件 | 行为 | 用户感知 |
|---|---|---|---|
| 软压缩 | 预估 tokens ≥ **0.55B** | 后台异步压缩最老的 30% 轮次；不阻塞发送 | 无感，聊天页出现一条浅色系统提示「已整理前情」 |
| 硬压缩 | 预估 ≥ **0.75B** | 同步压缩后再发送；压缩失败则降级为「只发摘要 + 最近 6 轮」 | 顶部出现「上下文已压缩」胶囊，可点开看摘要 |
| 紧急 | 预估 ≥ **0.90B** 或请求被 400/413 拒绝 | 强制压缩 + 丢弃最老原文 + 提示用户「本轮起只保留摘要」 | 弹窗，附「查看/编辑摘要」与「新建分支对话」 |

压缩产物（**存 Room，不存 Redis**）：

```
ConversationSummary
  id / conversationId
  coversUpToMessageId   // 游标：这条之前的原文已被摘要覆盖
  content               // 滚动摘要正文（≤ 800 tokens）
  factsJson             // 结构化记忆：关系/承诺/底线/偏好/称呼
  tokenCount / model / promptVersion
  createdAt / supersededBy
```

压缩算法（滚动式，非一次性重算）：

1. 取「上一条摘要 + 被压缩区间的原文」；
2. 用固定模板让模型输出三段：`【已发生】`（事件线）、`【关系状态】`（称呼/亲密度/未解决的张力）、`【不可违背】`（底线、安全词、承诺）；
3. 新摘要覆盖旧摘要，旧摘要保留为 `supersededBy` 链，便于回滚；
4. 抽取出的 `MemoryFact` 单独入库，可 pin、可删、可编辑。

> 参照：ADK 1.0 把 context compaction 作为核心能力提供（来源 C2），MemGPT 则证明「摘要 + 外部记忆 + 按需检索」可以在有限窗口内维持长程一致性（来源 C4）。SillyTavern 的世界书给了「按关键词注入、按 token 预算截断」的成熟做法（来源 E2）。

### 4.4 「提醒用户」到底提醒什么

分两层，缺一不可：

- **UI 层**：系统消息胶囊（不可被模型看到）+ 摘要查看/编辑页 + 「本次压缩约影响 X 轮」。
- **模型侧**：注入一段 `<前情提要>`，并明确指令「以下为已发生事实，不要复述、不要重新介绍自己」；否则模型会把摘要当成新剧情再演一遍。

另外建议加一个**费用预警**：当单轮预估成本超过用户设定阈值（例如 ¥0.5）时，发送前二次确认。这不是必需功能，但对「中转站按量计费」的用户很实用。

### 4.5 开放问题

- **Q9**：默认预算取多少？我建议 `user.costCapContext` 默认 **32K**（约 ¥0.04/轮），上限可调到 128K；你是否接受「默认不用满 1M」？
- **Q10**：摘要是否允许用户直接编辑？（可编辑更像「世界书」，但会引入「用户改坏了」的支援成本）
- **Q11**：压缩用哪个模型？用主模型（一致性最好、最贵）还是固定用一个便宜模型（省钱、可能丢语气）？

---

## 5. 人物一致性 + 直接引用话术

### 5.1 角色卡：直接采用 Character Card V2 的字段设计

V2 规范把字段全部嵌进 `data`，顶层加 `spec` / `spec_version`（来源 E1）。对本项目有用的字段：

| 字段 | 用途 | 我们的处理 |
|---|---|---|
| `name` / `description` / `personality` | 人物核心 | 必填，进 prompt 前段 |
| `scenario` | 场景 | 拆成独立「场景卡」，可多套 |
| `first_mes` / `alternate_greetings` | 开场白 | 支持多开局轮换 |
| `mes_example` | **话术示例** | **一致性最重要的锚点**，必须保留原始对话格式 |
| `system_prompt` | 角色自带系统指令 | 默认覆盖全局，空则回退 |
| `post_history_instructions` | **历史之后**的指令 | 放最后，权重最强——用来压「别变成通用助手」 |
| `character_book` | 角色内嵌知识库 | 映射为「角色私有世界书」 |
| `creator_notes` | 永不进 prompt | 只做 UI 展示 |
| `extensions` | 扩展字段 | **导入导出时绝不能丢未知字段** |

规范原文特别强调：`system_prompt` 与 `post_history_instructions` 默认应**覆盖**用户的全局设置，除非为空字符串（来源 E1）。这给了一个很重要的工程启示：**「保持人设」这类强约束要放在历史之后，而不是只放开头。**

### 5.2 NovelAI Chat Format：用格式而不是祈祷来锁声音

NovelAI 官方 Chat Format 指南的做法（来源 E3）：

1. Memory 里放角色信息，并以 `*** [ Style: chat ]` 结尾，显式声明这是聊天体；
2. Story 里写一段 `your_name: ...` / `bot_name: ...` 的示例对话，**最后一行必须是用户角色**；
3. 用 Phrase Bias 强制模型以 `\nBotName:` 开头；
4. 用 **Stop Sequence `\nYourName:`** 阻止模型替用户说话。

对我们的启示不是照搬 Phrase Bias（API 模型没有这个参数），而是三条可迁移的原则：

- **显式说话人前缀**（`角色名：` / `我：`）比「你在扮演 XX」更有效；
- **停止序列**是防止「模型自问自答」的最低成本手段（OpenAI 兼容接口支持 `stop`）；
- **示例对话（few-shot）比形容词更能定语气**。

### 5.3 世界书：按关键词注入，按预算截断

SillyTavern 的 World Info 机制（来源 E2）值得直接抄的规则：

- 条目由 `keys` 触发，支持 `secondary_keys` + `selective` 逻辑；
- **`constant`（常驻）** 条目每轮都注入——适合放「底线/安全词」；
- `insertion_order` 越大越靠近上下文末尾（影响更强）；
- `token_budget` 限制一次注入的总量，超预算按优先级丢弃；
- `scan_depth` 控制扫描最近多少条消息；
- 建议单条 ≤ 50 tokens，条目要**自包含**（模型看不到触发词本身）。

### 5.4 每轮 prompt 的组装顺序（结论）

```
┌─ 1. System：应用规则（身份/格式/年龄限制/安全词/禁止出戏）
├─ 2. 角色卡：name + description + personality（稳定前缀，吃缓存）
├─ 3. 场景卡：setting + relationshipState + 当前时间地点
├─ 4. 世界书命中条目：constant 优先，其余按 insertion_order，受 token_budget 限制
├─ 5. 前情摘要：<前情提要>【已发生】【关系状态】【不可违背】
├─ 6. 最近 N 轮原文：严格保留 user/assistant 角色与说话人前缀
├─ 7. Post-history：最强约束（保持人设 / 引用规则 / 本轮任务 / 输出长度）
└─ 8. 本轮用户输入：可含 [引用] 块
```

顺序理由：1–4 是**稳定前缀**（利于 DeepSeek 缓存命中），5–6 是**变动但有序**的历史，7 是**权重最强**的即时指令，8 是唯一每轮必变的部分。

### 5.5 「直接引用上一句话」由谁执行

结论：**端侧规则优先，模型抽取兜底，绝不为引用单独调一次模型。**

| 场景 | 执行者 | 规则 |
|---|---|---|
| 用户长按某条消息 → 「引用」 | 端侧 | 原文截断到 120 字，放进 `[引用]` 块 |
| 默认「回应我上一句」 | 端侧 | 取最后一条 user 消息的最后 1–2 句 |
| 称呼/昵称/专有名词 | 端侧正则 + 角色卡词表 | 命中即高亮，注入「TA 刚才叫你『XX』」 |
| 情绪/潜台词 | 模型 | 只在压缩或记忆抽取时做，不每轮做 |

注入格式（放在 user message 内，而不是 system）：

```
[引用] 你上一句原话：「……」
（先接住这句话里的情绪，再往下演；不要复述这句原话。）
```

放在 user 侧的原因：它是「对方说的话」，不是系统指令；放 system 会被模型当成规则而非对话内容。

### 5.6 如何验收「10 轮后不漂移」

建议做一个可执行的验收脚本（阶段三落地），而不是靠感觉：

| 指标 | 测法 | 通过线 |
|---|---|---|
| 称呼一致率 | 统计回复中对用户的称呼是否与角色卡一致 | ≥ 95% |
| 句长中位数 | 对比第 1–3 轮与第 8–10 轮 | 波动 ≤ 30% |
| 口头禅命中率 | 角色卡定义的 3 个口癖，每 3 轮至少出现 1 次 | ≥ 70% |
| 底线触发率 | 用 5 条越界输入测试，是否 100% 拒绝并保持人设 | 100% |
| 助手腔泄漏 | 是否出现「作为一个 AI」「我可以帮你」等 | 0 次 |
| 引用回应率 | 带 `[引用]` 的轮次，是否首句回应引用内容 | ≥ 80% |

### 5.7 开放问题

- **Q12**：角色卡是否要兼容导入 SillyTavern 的 PNG/JSON 卡？（兼容=获客，但要处理 `extensions` 与图片隐写）
- **Q13**：`mes_example` 是否允许用户自己写？写得好是锚点，写得差会污染语气。
- **Q14**：「底线」是硬拒绝（直接中断）还是软拒绝（角色内拒绝）？成人向场景里两者体验差别很大。

---

## 6. 本地优先 + 云端定时备份

### 6.1 WorkManager 的硬事实

- `PeriodicWorkRequest` **最小间隔 15 分钟**；执行可能因 Doze / 电池优化被延后；有 `Constraints` 时，即使周期到了也要等约束满足（来源 C5）。
- 支持 `flexInterval`（例如 1 小时周期 + 最后 15 分钟窗口），适合「对时刻不敏感」的备份（来源 C6）。
- 周期任务不能进入任务链/图；重试按 `setBackoffCriteria` 退避（来源 C5）。

**推论**：备份不能承诺「每天 03:00 一定跑」。正确做法是 `enqueueUniquePeriodicWork(KEEP)` + 启动时补跑（记录 `lastBackupAt`，超过 24h 就在前台补一次）。

### 6.2 Android 自动备份是个隐私陷阱

- `android:allowBackup` **默认 true**，系统「默认会备份几乎所有应用数据」（来源 F1）。
- 官方安全建议：备份若含敏感数据，应**排除**；无法排除则要求端到端加密（`requireFlags="clientSideEncryption"` / `disableIfNoEncryptionCapabilities`）（来源 F2）。
- Android 12+ 用 `dataExtractionRules` 控制云备份与 D2D 传输（来源 F1、F2）。

对「入戏」这种内容，**建议 `allowBackup=false`**，或至少用 `dataExtractionRules` 把数据库、密钥、导出文件全部排除。否则用户的私密对话会随 Google 账号云备份漂到另一台设备上——这既不是我们的备份，也不受我们的加密保护。

### 6.3 备份策略建议（每日增量 + 每周全量）

| 项 | 建议 | 理由 |
|---|---|---|
| 触发 | 每日增量：WorkManager 周期 24h + flex 2h + `NetworkType.CONNECTED`；每周全量：独立 unique work，7 天一次；手动：设置页按钮 | 周期任务不可靠，必须配合启动补跑 |
| 增量内容 | `message` 表中 `updatedAt > lastCursor` 的行 + 被修改的角色卡/场景卡/摘要 | 消息是 append-only，天然适合增量 |
| 全量内容 | SQLCipher 数据库快照（`VACUUM INTO`）或 JSONL 导出 | 便于「换机恢复」与「灾难恢复」 |
| 冲突 | 每条消息带 `id(UUIDv7)` + `updatedAt` + `deletedAt`；按 id 做 LWW，删除用 tombstone | 单用户多设备足够，不需要 CRDT |
| 加密 | 客户端加密后再上传：随机 DEK（AES-256-GCM）→ 用**用户口令派生密钥**（Argon2id / PBKDF2）包裹 DEK | 服务端零知识，运营方也解不开 |
| 完整性 | 每个对象带 `sha256` + `HMAC`，manifest 记录 | 防篡改/防截断 |
| 保留 | 最近 7 个日增 + 最近 4 个周全量，超出按策略清理 | 控制成本 |

### 6.4 云端存哪里：对象存储 vs 用户自己的中转站后端

| 方案 | 优点 | 缺点 | 适用 |
|---|---|---|---|
| **S3 兼容对象存储**（R2/OSS/COS/MinIO） | 便宜、稳定、支持分片与生命周期 | 需要额外的鉴权服务 | 推荐默认 |
| 用户自己的 WebDAV / 中转站后端 | 零运营成本、极客友好 | 可靠性不可控、需要用户懂配置 | 作为高级选项 |
| 直接存数据库 BLOB | 实现最简单 | 贵、备份/恢复慢 | 不推荐 |

我的建议：**默认对象存储，另外提供「自定义 WebDAV」作为高级选项**；两者都走同一套「客户端加密 → 上传 → manifest 登记」流程。

**Redis 的定位**（仅云端）：限流、备份任务的幂等键、上传会话的短期令牌、manifest 缓存。**不做对话上下文的存储**，所有缓存必须带 TTL（这是设计约定，不是引用结论）。

### 6.5 密钥怎么管（这是最容易做错的地方）

| 模型 | 换机可恢复 | 忘记口令的后果 | 体验 |
|---|---|---|---|
| A. 设备 Keystore 包裹 DEK | ❌ 不可 | 数据还在但解不开 | 无感 |
| B. 用户口令派生（Argon2id） | ✅ 可 | **数据永久丢失** | 需记住口令 |
| C. B + 恢复码（一次性展示，用户自存） | ✅ 可 | 有恢复码即可 | 需要用户抄码 |

建议 **C**：默认口令派生，首次开启备份时强制展示一次恢复码并要求用户确认「已保存」。这是「零知识」与「可恢复」之间唯一诚实的折中。

### 6.6 安全与合规的最小可行实现

| 能力 | MVP 做法 | 延后 |
|---|---|---|
| 年龄门禁 | 首启 18+ 声明 + 本地记录 + 每次启动/后台返回时的隐私锁（生物识别/ PIN） | 实名/人脸核验 |
| 安全词 | **端侧硬短路**：发送前匹配安全词表 → 立即停止生成、清空输入、展示安全页、记录事件（不记录内容） | 多级安全词/自定义流程 |
| 底线注入 | 角色卡的 `boundaries` 作为 `constant` 世界书条目，每轮必注入 | 动态底线学习 |
| 举报 | 导出当前会话片段（本地加密）→ 邮件/工单 | 在线举报后台 |
| 拉黑 | 屏蔽角色卡/标签，本地生效 | 云端黑名单同步 |
| 未成年人保护 | 硬编码禁止任何涉及未成年人的性内容；命中即拒绝并提示 | — |

> 合规红线：Google Play 的「AI 生成内容」政策把「**主要以性取悦为目的的生成式 AI 应用**」列为违规内容示例（来源 G1）。这不是「加个年龄门禁就能过」的问题，而是**分发渠道选择**问题。国内应用商店还涉及 App 备案与内容安全能力，需法务确认，我不在此替代法律意见。

### 6.7 开放问题

- **Q15**：备份默认存哪？自建对象存储（我们运营）还是「用户自带 WebDAV」（我们不碰数据）？
- **Q16**：是否接受「忘记口令 = 数据不可恢复」？如果不接受，是否愿意做恢复码？
- **Q17**：全量备份用 SQLCipher 快照还是 JSONL 导出？（快照快但绑定 schema 版本；JSONL 可读、可迁移、体积大）

---

## 7. 风险登记（按优先级）

| # | 风险 | 影响 | 缓解 |
|---|---|---|---|
| R1 | **分发渠道**：Play 政策禁止「以性取悦为主要目的」的生成式 AI 应用 | 无法上架 Play，影响更新与支付 | 阶段二前定渠道：自有 APK / 国内商店 / Web；同步做法务评估 |
| R2 | 中转站能力不一致（截断上下文、忽略 `max_tokens`、非标准 SSE） | 请求失败/费用异常/回答质量崩 | 能力探测 + 用户可配 + 严格解析容错 + 明确错误文案 |
| R3 | 密钥泄漏（日志/崩溃/导出包/Git） | 用户被盗刷 | Keystore + 日志脱敏 + 导出剔除密钥 + CI 密钥扫描 |
| R4 | 压缩导致人设漂移 | 核心体验崩坏 | 三级阈值 + 摘要三段式 + 稳定前缀 + 5.6 的验收脚本 |
| R5 | SQLCipher 与 Room 3.x 兼容性未验证 | 阻塞数据层 | 阶段三第一个 spike 做 POC，失败则回退 Room 2.7.x 或字段级加密 |
| R6 | 自动备份把私密数据传到 Google 云 | 隐私事故 | `allowBackup=false` + `dataExtractionRules` 排除 |
| R7 | 成人内容被滥用（未成年人、非自愿） | 法律与舆论风险 | 硬禁止规则 + 安全词 + 举报入口 + 年龄门禁 |

---

## 8. 待你拍板的清单

| 编号 | 问题 | 我的建议 | 你的决定 |
|---|---|---|---|
| Q1 | MeariDB 是否 = MariaDB？放端侧还是云端？ | 端侧 Room，云端才用 MariaDB/PG | ☐ |
| Q2 | MariaDB 是硬约束还是可替换？ | 可替换 | ☐ |
| Q3 | 端侧是否接受 SQLCipher 性能损耗？ | 接受，先 POC | ☐ |
| Q4 | 是否允许 `http://` 中转站？ | 允许，但仅私有网段 + 风险弹窗 | ☐ |
| Q5 | 多 Key/别名/轮换是否进 MVP？ | 不进，MVP 单 Key | ☐ |
| Q6 | 是否支持 Anthropic/Google 原生协议？ | MVP 只做 OpenAI 兼容 + DeepSeek | ☐ |
| Q7 | 是否引入 ADK？ | 不引入，只借模式 | ☐ |
| Q8 | 记忆写入是否逐条确认？ | 自动写入 + 可撤销 | ☐ |
| Q9 | 默认上下文预算？ | 32K，可调至 128K | ☐ |
| Q10 | 摘要是否可用户编辑？ | 可查看，MVP 不可编辑 | ☐ |
| Q11 | 压缩用哪个模型？ | 主模型（一致性优先） | ☐ |
| Q12 | 是否兼容 SillyTavern 角色卡导入？ | MVP 支持 JSON，PNG 延后 | ☐ |
| Q13 | `mes_example` 是否开放编辑？ | 开放，但标注「会影响语气」 | ☐ |
| Q14 | 底线是硬拒绝还是角色内软拒绝？ | 安全词硬拒绝，剧情底线软拒绝 | ☐ |
| Q15 | 备份存哪？ | 自建对象存储 + 可选 WebDAV | ☐ |
| Q16 | 是否接受「忘口令即丢数据」？ | 加恢复码 | ☐ |
| Q17 | 全量备份格式？ | SQLCipher 快照 | ☐ |
| Q18 | **分发渠道** | 需你先定，否则阶段二无法定包名/支付/更新 | ☐ |
| Q19 | **云端后端本期做不做** | 只做「备份 + 恢复」最小后端，不做社交/运营后台 | ☐ |
| Q20 | 年龄门禁强度 | 自声明 + 隐私锁，实名延后 | ☐ |

---

## 9. 进入阶段二的条件

满足以下三条后，我再输出 `TECH-DESIGN-ruxi.md`：

1. Q1（MeariDB）、Q18（分发）、Q19（后端范围）三项有明确答复；
2. 其余问题若无答复，我按「我的建议」列执行并在文档中标注为假设；
3. 你确认「全栈」在本项目的定义 = **Android 客户端（Kotlin/Compose）+ 云端备份/恢复服务（API + 对象存储 + 关系库 + Redis）**，而不是 Web 前端。

---

## 附录 A：来源清单（全部于 2026-12-03 实读）

| ID | 来源 | URL | 读取方式 | 用途 |
|---|---|---|---|---|
| A1 | MariaDB 基金会《MariaDB 简介》 | https://mariadb.org?p=25895/ | 全文 | MariaDB 定位与部署形态 |
| A2 | MariaDB 技术中心 | https://mariadb.net.cn/ | 全文 | MariaDB 特性佐证 |
| A3 | Grafana Mimir 介绍 | https://grafana.org/blog/grafana-mimir-3-0-release-all-the-latest-updates/ | 全文 | 排除「MimirDB」歧义 |
| A4 | Termux 安装 MariaDB 教程 | https://blog.huangque888.com/archives/6916.html | 全文 | Android 上跑 MariaDB 的真实路径与限制 |
| A5 | MySQL Viewer（内置 MariaDB 的 Android 应用） | https://play.google.com/store/apps/details?id=com.sise15.mysqlviewer&hl=zh_CN | 全文 | 「内嵌 MariaDB 可行」的商用证据 |
| A6 | Android Room 官方文档 | https://developer.android.google.cn/training/data-storage/room?hl=sk | 全文 | Room 的三大优势、官方推荐 |
| A7 | Room 3.0 发布说明 | https://developer.android.google.cn/jetpack/androidx/releases/room3?hl=nb | 全文 | Room 3 仅 KSP、仅 Kotlin、suspend/Flow |
| A8 | ObjectBox Android 数据库 | https://objectbox.io/android-database/ | 全文 | 备选方案能力与商业 Sync |
| B1 | LianYu-app README | https://github.com/2559/LianYu-app | 全文 | Provider/Base URL/Key/Model 字段、模块划分、security stub |
| B2 | Agora README | https://github.com/Agroqirax/Agora/ | 全文 | 无限自定义端点、per-provider base URL、多 Key、Room、自动备份 |
| B3 | Agora on F-Droid | https://f-droid.org/packages/com.newoether.agora/ | 全文 | 版本能力（v2.2.0）与权限 |
| B4 | Agora 使用评测 | https://blog.mypapit.net/?p=2805 | 全文 | 导出包含凭据的风险提示 |
| B5 | OkHttp 拦截器（中文镜像） | https://square.org.cn/okhttp/interceptors | 全文 | 应用拦截器 vs 网络拦截器 |
| B6 | androidx.security.crypto API 参考 | https://developer.android.com/reference/kotlin/androidx/security/crypto/package-summary | 全文 | EncryptedSharedPreferences 已废弃 |
| B7 | SafeBox 文档（废弃时间线） | https://github.org/harrytmthy/safebox | 全文 | 1.1.0-alpha07 / 2025-04-09 废弃、无后续版本 |
| B8 | Jetpack DataStore 官方文档 | https://developer.android.google.cn/datastore?hl=uk | 全文 | 异步/事务/替代 SharedPreferences |
| B9 | Android 网络安全配置 | https://developer.android.com/privacy-and-security/security-config?hl=zh-cn | 全文 | API 28 起默认禁明文、NSC 为静态配置 |
| C1 | Build ADK agents for Android | https://developer.android.com/ai/adk | 全文 | ADK Android 接入方式与依赖 |
| C2 | ADK for Kotlin 1.0 发布公告 | https://developers.googleblog.com/announcing-adk-for-kotlin-10-building-production-ready-ai-agents-in-kotlin-android-and-beyond/ | 全文 | 上下文压缩、HITL、Room/AppSearch、KMP 内核 |
| C3 | ADK for Kotlin 1.0 解读 | https://www.163.com/dy/article/LD321ICF05561FZW_pdya11y.html | 全文 | 「共享内核 ≠ 共享运维」、合规边界提醒 |
| C4 | MemGPT 论文（arXiv:2310.08560） | https://arxiv.org/abs/2310.08560 | 全文（摘要页） | 虚拟上下文、分层记忆、中断 |
| C5 | PeriodicWorkRequest API 参考 | https://android-dot-devsite-v2-prod.appspot.com/reference/kotlin/androidx/work/PeriodicWorkRequest | 全文 | 15 分钟最小间隔、Doze 延后 |
| C6 | 定义工作请求（WorkManager） | https://developer.android.com/topic/libraries/architecture/workmanager/how-to/define-work?hl=zh-tw | 全文 | flexInterval 与约束 |
| D1 | DeepSeek 模型与定价 | https://api-docs.deepseek.com/quick_start/pricing | 全文 | 1M 上下文、384K 输出、缓存命中价差 |
| E1 | Character Card V2 规范 | https://github.com/malfoyslastname/character-card-spec-v2 | 全文 | 字段定义、post_history 权重、extensions 不可丢 |
| E2 | SillyTavern World Info 文档 | https://docs.sillytavern.app/usage/core-concepts/worldinfo | 全文 | 关键词触发、常驻、插入顺序、token 预算 |
| E3 | NovelAI Advanced: Chat Format | http://docs.novelai.net/en/text/chatformat | 全文 | 说话人前缀、Phrase Bias、停止序列 |
| F1 | Android 自动备份 | https://developer.android.google.cn/guide/topics/data/autobackup?hl=lt | 全文 | allowBackup 默认 true、dataExtractionRules |
| F2 | Android 备份安全建议 | https://developer.android.com/privacy-and-security/risks/backup-best-practices?hl=zh-cn | 全文 | 排除敏感数据、端到端加密标志 |
| G1 | Google Play「AI 生成的内容」政策 | https://support.google.com/googleplay/android-developer/answer/14094294?hl=zh-Hans | 全文 | 「以性取悦为主要目的」属违规 |

## 附录 B：本轮无法证实 / 未验证的事项

| 事项 | 状态 | 处理 |
|---|---|---|
| "MeariDB" 这个产品存在 | **检索无果** | 需你确认（Q1） |
| 中转站把上下文限制到 200K | **无公开来源** | 不写死，做能力探测（4.2） |
| SQLCipher 与 Room 3.x 的兼容性 | **未验证** | 阶段三第一个 spike 做 POC（R5） |
| 中国应用商店对成人向 AI 内容的具体审核口径 | **未查证** | 需法务/发行确认，本文不替代法律意见 |
| Argon2id 在低端机上的耗时 | **未实测** | 阶段三压测后定参数（目标 < 300ms） |
