# DayTale 管理台 PRD

**文档版本：** V1.0（已实施，已部署）
**创建日期：** 2026-12-05
**产品名称：** DayTale
**功能模块：** 项目管理台（Admin Console）
**文档状态：** M1–M4 已实现、验证并部署到生产（`admin.luckysuxin.top`）；Cloudflare Access 与场景验收待完成，见实施记录 §5
**优先级：** P0（P0/P1/P2 全部纳入 V1 范围，优先级仅表示实施顺序）

## 1. 项目背景与定位

DayTale 当前只有面向终端用户的产品界面（`daytale.luckysuxin.top`），没有任何运营侧能力：

1. 无法查看用户量、内容量、存储用量等整体数据。
2. 无法处理异常账号（封禁、强制下线、重置密码）。
3. 软删除后的物理清理完全依赖 cron（`worker/jobs/cleanup.ts`，每 10 分钟），失败任务不可见、不可手动干预。
4. 上传中断、清理失败可能产生 R2 孤儿对象，目前无对账手段。
5. Better Auth 中不存在 role/admin 概念，无任何管理入口。

管理台定位为**站长（单人运营者）专用的运维后台**，解决三类问题：看数据、管内容与账号、盯后台任务。它不是用户功能，不做成传统网盘管理后台（与 PRD §产品原则一致），只做运营必需的最小集。

## 2. 产品目标与原则

### 2.1 目标

- 提供全站数据概览：用户、相册、时刻、照片、存储用量、上传趋势。
- 提供账号管理能力：封禁/解封、撤销会话、重置密码。
- 让清理链路可见可控：任务队列、失败重试、cron 运行历史。
- 提供跨用户内容浏览与软删除/恢复能力。
- 提供 R2 与 D1 的存储对账，发现并回收孤儿对象。
- 管理台所有写操作留痕，可审计。

### 2.2 原则

1. **管理台是主站的旁路，不是主站的一部分。** 管理台代码不进入主站 bundle，管理台故障不影响主站。
2. **不引入新依赖。** 复用现有栈：Hono、Drizzle、Better Auth（官方 admin 插件）、TanStack Query、Tailwind tokens、`components/ui` 原语。
3. **不发明新契约。** API envelope、错误码、分页全部沿用 Technical-Spec §9/§10；不新增错误码。
4. **不泄露存在性。** 已登录非 admin 访问任何 `/api/admin/*` 一律 404。
5. **管理台不绕过数据规则。** 软删除、清理入队、object key 服务端生成等既有规则对 admin 同样生效；admin 只是拥有跨用户视野，不是拥有物理删除特权。
6. **纵深防御。** 边缘（Cloudflare Access）→ 应用（requireAdmin）→ 数据（审计日志）三层，任何一层失效不导致裸奔。

## 3. 用户与使用场景

唯一用户：站长本人（Better Auth `user.role = "admin"` 的账号，V1 预期仅 1 个）。

**场景 A：日常巡检。** 打开 `admin.luckysuxin.top`，经 Cloudflare Access 邮箱 OTP 放行，再用 DayTale 账号登录，查看概览页：昨日新增用户、上传量、存储用量、最近一次 cron 清理结果、失败任务数。

**场景 B：处理异常账号。** 搜索目标用户 → 查看详情（内容量、注册时间、活跃会话）→ 封禁（可带原因与期限）→ 该用户所有会话立即失效。必要时解封。

**场景 C：清理任务失败。** 概览页提示失败任务 > 0 → 进入清理任务页查看 `lastError` → 修复原因后手动重试（重置 `nextAttemptAt`，等待下一轮 cron）→ 确认任务 done。

**场景 D：内容处置。** 接到投诉或发现异常内容 → 按用户/相册浏览 Moment 与照片 → 软删除（走与用户侧删除完全相同的软删 + 清理入队链路）→ 误删时在物理清理完成前恢复。

**场景 E：存储对账。** 定期触发孤儿扫描 → 查看报告（R2 中存在但 D1 无引用的对象）→ 勾选确认后入队清理。扫描默认只读，入队是独立动作。

**场景 F：审计追溯。** 在审计日志页按操作类型/时间检索：谁在何时封禁了谁、删除了什么、重试了哪个任务。

## 4. 功能范围

P0/P1/P2 **全部属于 V1 交付范围**，优先级表示实施顺序（见 §11 里程碑）。

| 模块 | 优先级 | 说明 |
| --- | --- | --- |
| 基础设施（子域、Host 分流、Access、admin 插件、requireAdmin、审计写入） | P0 | 一切模块的前置 |
| 概览 Dashboard | P0 | 核心计数、存储用量、上传趋势、清理健康度 |
| 用户管理 | P0 | 列表/搜索/详情、封禁/解封、撤销会话、重置密码 |
| 清理任务监控 | P0 | 任务队列、失败重试、cron 运行历史 |
| 审计日志 | P0 | 所有写操作落库 + 查询页 |
| 内容管理 | P1 | 跨用户浏览 Album/Moment/Asset，软删除与恢复 |
| 存储对账 | P1 | 孤儿扫描报告 + 确认入队 |
| 系统信息页 | P2 | 只读运行配置、cron 计划、Cloudflare dashboard 入口 |

### 4.1 明确不做（V1）

| 不做 | 原因 |
| --- | --- |
|  impersonation（以用户身份登录） | 单人运营暂无必要，且涉及会话伪造风险，留待 V2 |
| 多管理员与细粒度权限（RBAC） | 只有站长一人，`role = admin` 单档足够 |
| 物理删除任何数据 | 物理删除只属于 cron 清理链路，管理台永不直删 R2/D1 行 |
| 在线修改运行配置（vars） | vars 改动即生产变更，走 wrangler 部署流程，管理台只读展示 |
| 自建日志/监控系统 | observability 已开启，直接链接 Cloudflare dashboard |
| 管理台图片本地缓存 | 管理台低频访问，直接 `<img>` 加载签名 URL，不接缓存管理器 |

## 5. 功能需求

### 5.1 概览 Dashboard（P0）

指标卡片：

- 用户总数、近 7 天新增用户。
- Album / Moment / Asset 总数（均只计 `deletedAt IS NULL`）。
- 逻辑存储用量：`SUM(assets.size)`，条件 `status = 'ready' AND deletedAt IS NULL`。以 D1 为权威口径，物理口径差异由存储对账（§5.6）解释。
- 待清理量：`storage_deletion_jobs` 中 `pending / processing / failed` 计数；过期草稿待清理量。

趋势图：近 30 天每日上传照片数与新增用户数（按 `createdAt` 聚合，V1 用简单柱状/折线，不引入图表库以外的新依赖；若现有依赖无图表能力，用纯 CSS/SVG 绘制，**不新增图表依赖**）。

清理健康度：最近一次 cron 运行时间、结果摘要（来自新增 `cleanup_runs` 表，§9.2）、当前失败任务数；失败 > 0 时显著标红并链接到清理任务页。

性能约束：聚合查询允许分钟级延迟；多个 count 并行读取即可，**不使用交互事务**（D1 不支持）。概览接口单次响应目标 < 1s。

### 5.2 用户管理（P0）

- **列表**：分页 + 按邮箱/昵称搜索；列：邮箱、昵称、注册时间、封禁状态、相册/照片计数。
- **详情**：基础资料、内容统计、活跃会话列表（sessionId 仅展示脱敏尾号，不展示完整 token——session token 本身永不返回）。
- **封禁/解封**：Better Auth admin 插件 `banUser / unbanUser`；封禁可填原因与到期时间；封禁即撤销该用户全部会话（插件行为）。被封禁用户登录被拒，其数据保留不动。
- **撤销会话**：`revokeUserSessions`，不封禁账号，仅强制全部下线。
- **重置密码**：管理员设置临时密码（插件 `setUserPassword`）+ 撤销全部会话；V1 不做邮件通知流程，由站长线下告知。
- **禁止操作**：不能删除用户、不能修改用户邮箱、不能给自己封禁/降级（防锁死，服务端校验 `actorUserId !== targetUserId`）。

### 5.3 清理任务监控（P0）

- **任务列表**：`storage_deletion_jobs` 按状态筛选（pending/processing/failed/done），展示 objectKey、assetId、attemptCount、nextAttemptAt、lastError、时间戳；默认按 `nextAttemptAt` 排序。
- **手动重试**：仅对 `failed` 任务开放；将状态重置为 `pending`、`nextAttemptAt = now`、`attemptCount` 保留（供审计），等待下一轮 cron 执行。管理台不直接执行删除。
- **cron 运行历史**：`runCleanup` 每轮结束写入一条 `cleanup_runs` 记录（开始/结束时间、五个阶段各自的处理计数、错误摘要、整体 status）。列表展示最近 N 轮。写入失败不阻断清理本身（try/catch + 结构化日志）。
- **只读边界**：不提供创建/删除任务入口；任务只能由业务删除链路产生，或由存储对账（§5.6）确认入队。

### 5.4 审计日志（P0）

- 管理台**所有写操作**（封禁、解封、撤销会话、重置密码、内容软删/恢复、任务重试、孤儿入队）在同一个 `runBatch` 中写入 `admin_audit_logs`，与业务变更同批提交，保证不丢审计。
- 字段：操作者、action、目标类型/ID、detail（JSON 文本，**不含密码明文、session token、完整签名 URL**）、时间。
- 查询页：按 action、目标类型、时间范围筛选，分页倒序。
- append-only：V1 不提供任何修改/删除审计记录的接口；保留策略（如 180 天后归档）推迟到 V2。

### 5.5 内容管理（P1）

- **浏览**：按用户 → Album 列表 → Moment 列表 → Asset 网格逐级下钻；支持 `includeDeleted` 开关查看已软删内容（默认关闭）。所有列表带归属用户标识。
- **图片预览**：新增 admin 级批量签发接口（§8），签名机制与用户侧完全一致（签名只覆盖 objectKey + expiry，鉴权发生在签发时的 requireAdmin）。**图片网关零改动**；管理台用原生 `<img>` 展示，不 fetch 字节，因此网关 CORS 白名单无需加入 admin origin。
- **软删除**：Album/Moment/Asset 三级，走与用户侧删除**相同的服务链路**（软删标记 + 清理任务入队），只是跳过 ownership 校验、换成 admin 校验。禁止手写平行删除逻辑。
- **恢复**：仅当 `deletedAt` 非空且对应清理任务尚未完成（R2 对象仍在）时允许；恢复 = 清除 `deletedAt` + 取消未执行的清理任务，同一 `runBatch` 提交。若对象已物理删除，返回 422 `INVALID_STATE`，明确提示不可恢复。
- **边界**：不提供内容编辑（改标题/改日期等）——那是用户的事；管理台只浏览、下架、恢复。

### 5.6 存储对账（P1）

- **扫描**：分页列举 R2 对象（每轮扫描限最大页数，返回 cursor 供续扫），与 D1 中 `assets.originalKey / thumbnailKey` 全集比对，得出三类结果：孤儿对象（R2 有、D1 无引用）、悬空引用（D1 有、R2 无对象）、正常。
- **报告**：V1 为会话内即时报告（前端增量拉取拼接），不落库；展示 key、大小、lastModified。
- **入队**：孤儿对象需人工勾选确认后调用入队接口，写入 `storage_deletion_jobs`（`objectKey` 唯一约束天然防重复）。
- **安全护栏**：仅允许入队 `lastModified` 早于 24 小时的孤儿对象，避免与正在进行的上传（intent 已建、对象刚 PUT、complete 未到）竞态。悬空引用 V1 只报告不处理。
- **默认只读**：扫描本身零写入；入队是独立的、需确认的写操作，落审计。

### 5.7 系统信息页（P2）

- 只读展示当前生效的非敏感运行配置：上传大小/数量上限、访问/上传 URL TTL、草稿保留天数、cron 计划、限流档位。**永不展示任何 secret、`.dev.vars` 值、完整签名 URL。**
- Cloudflare dashboard 快捷链接：Workers Logs、D1、R2、Zero Trust。
- 版本信息：构建时间 / commit hash（构建时注入，可选）。

### 5.8 更新日志（P1）

- **一次部署 = 一个版本 = 一条记录**。版本号取自 `package.json` 的 `version`，格式 `x.y.z`，从 `0.1.10` 起算。
- **段位职责**：末段每次部署自动 +1（脚本负责）；中段在“一个有名字的功能批次”落地时手动 +1；大段只在**旧数据、旧链接或旧使用习惯会失效**的换代时手动 +1（如单用户改多租户、对象键格式变更）。加页面、换视觉、重构目录都不算大版本。
- **时间线**：`/changelog` 按 `deployedAt` 倒序展示，每条给出：版本号、部署时间、Worker Version ID（前 8 位）、本次随包上线的提交（type 标签 + subject + 短 sha）。
- **提交口径**：上次发布记录的 `head_sha..HEAD` 之间的所有 commit；首次发布无基线时取最近 20 条。**记录只追加，不修改**——发布记录是历史，不是可编辑内容。
- **成本**：记录由打包脚本在 `wrangler deploy` 成功后直接写 D1，不经过 Worker，因此不占运行时、不需要额外凭据，也不会因为管理台登录态失效而漏记。
- **用户端**：设置页「账号」卡片展示当前版本号（纯数字，不带 `v` 前缀），与 `package.json` 同源，不额外发请求。

## 6. 域名、部署与访问规划

### 6.1 地址规划

| 环境 | 主站 | 管理台 | 图片网关 |
| --- | --- | --- | --- |
| 生产 | `daytale.luckysuxin.top` | **`admin.luckysuxin.top`** | `img.luckysuxin.top`（不变） |
| 本地 | `localhost:5173` | **`localhost:5173/admin`**（Vite 会把 `/admin.html` 重定向到这里） | dev bucket 代理（不变） |

### 6.2 部署形态：独立子域 + 同一个 Worker

- `wrangler.jsonc` 的 `routes` 新增第三条：`{ "pattern": "admin.luckysuxin.top", "custom_domain": true }`。DNS 与证书仍由 `wrangler deploy` 托管。
- `worker/index.ts` 按 Host 分流：admin host 上的非 API 路径经 `env.ASSETS` 返回 `admin.html`（`run_worker_first` 已开启，Worker 掌控 fallback，不会落到主站 SPA）；`/api/admin/*` 只在 admin host 上挂载，主站 host 请求该前缀一律 404。
- `/img/*` 网关继续只在 img host 生效，不变。
- `workers_dev: false` 保持不动，杜绝旁路入口。
- 新增 var：`ADMIN_BASE_URL`（生产 `https://admin.luckysuxin.top`，本地 `.dev.vars` 覆盖为 `http://localhost:5173`），并加入 Better Auth `trustedOrigins`。`.dev.vars.example` 同步加占位。

### 6.3 前端形态：Vite 多页入口

- 仓库根新增 `admin.html`，入口 `src/admin/main.tsx`；`vite.config.ts` 的 rollup input 增加 admin 页。
- **admin 代码独立 chunk，不进主站 bundle**：主站 `index.html` 的依赖图中不得出现 `src/admin/*`；共享的只有 `components/ui` 原语、`@shared` schemas、设计 tokens。
- `src/admin/` 内部结构对齐主站（app/features/services），API 调用同样收敛到 api-client（admin 实例）+ TanStack Query，不直接 fetch。
- 复用 `@theme` token 类与 `font-display/font-sans` 既有设定，不另起设计系统；管理台布局为侧边导航 + 内容区的后台常规布局，视觉上与主站同族即可，不追求主站的纸感风格。

### 6.4 边缘防护：Cloudflare Access（Zero Trust）

- 在 Cloudflare Zero Trust 中为 `admin.luckysuxin.top` 建 self-hosted Access 应用，策略：邮箱 OTP，允许名单仅站长邮箱。免费额度足够单人使用。
- 这是**控制台手工配置步骤**，不进代码库；配置步骤与策略截图归档到实施记录文档。
- Access 只保护 admin hostname，主站与 img host 不受影响。

### 6.5 会话与 Cookie

- 管理台在 admin host 上**独立登录**（同一 Better Auth 实例、同一账号体系），cookie 保持 host-only。
- **不把 cookie domain 放宽到 `*.luckysuxin.top`**：那会让 img host 也收到会话 cookie，扩大泄露面。
- 站长在管理台用 `role = admin` 的账号登录；主站会话与管理台会话互不共享。

## 7. 认证、权限与安全

### 7.1 Better Auth admin 插件

- 启用官方 `admin` 插件（better-auth 内置，非新依赖），获得 `role`、`banned`、`banReason`、`banExpires` 字段与 ban/unban/revokeSessions/setUserPassword 服务端能力。
- `db/auth-schema.ts` 由 `pnpm auth:generate` 重新生成，**绝不手改**；业务表不动 auth schema。
- 插件自带的 `/api/auth/admin/*` HTTP 端点**不直接暴露给前端**：管理台路由在 service 层调用 `auth.api.*` 服务端方法，对外只呈现 §8 的 `/api/admin/*` 契约，保证 envelope 与审计统一。
- V1 不启用 impersonation 相关能力。

### 7.2 requireAdmin 中间件

- 顺序：`requireUser` → `requireAdmin`（校验 `user.role === "admin"` 且未被封禁）。
- 未登录访问 `/api/admin/*`：401 `UNAUTHENTICATED`（与 §9 一致；边缘已有 Access 拦截，此处不追求隐藏路由存在性）。
- 已登录但非 admin：**404 `NOT_FOUND`**，与全站"不泄露存在性"口径一致。
- admin host 的静态页面本身不做应用层拦截（Access 负责）；即使 Access 配置失效，非 admin 拿到的也只是一个所有接口都 404 的空壳。

### 7.3 首个管理员引导

- 部署并跑完 migration 后，由站长显式执行一次性 D1 语句将首个管理员账号（**suxin.l@qq.com**，已确认）的 `role` 置为 `admin`（`wrangler d1 execute`，属生产操作，需站长明确指令才执行）。
- **不做**基于环境变量邮箱的自动提权——vars 改动即生产变更，自动提权会引入配置面提权风险。

### 7.4 限流

- `wrangler.jsonc` 新增 `RATE_LIMIT_ADMIN`（namespace_id `1004`），建议 60 次/60 秒/用户，读写共用一档；管理台低频操作，一档足够。

### 7.5 数据安全红线（对管理台同样生效）

- 响应与日志中不得出现：密码明文、session token、R2 S3 凭证、完整签名 URL（审计 detail 中只存 objectKey / assetId）。
- `userId` 只来自验证过的 session；admin 接口的目标用户 ID 是**操作对象**参数，与操作者身份严格区分。
- 所有错误经 `ApiError` → `app.onError`，结构化 JSON 日志带 requestId。

## 8. API 契约

通用约定全部沿用 Technical-Spec §9/§10：成功 `{ data, meta? }`，失败 `{ error: { code, message, details } }`；分页参数与 meta 结构同现有列表接口；错误码只用固定表，**不新增**。

前缀统一 `/api/admin`，仅在 admin host 挂载。全部经 `requireUser + requireAdmin`。

### 8.1 概览与系统

| Method | Endpoint | 用途 | 优先级 |
| --- | --- | --- | --- |
| `GET` | `/api/admin/overview` | 概览指标 + 趋势 + 清理健康度 | P0 |
| `GET` | `/api/admin/cleanup-runs` | 最近 cron 运行历史 | P0 |
| `GET` | `/api/admin/system-info` | 只读运行配置 | P2 |

### 8.2 用户管理

| Method | Endpoint | 用途 | 优先级 |
| --- | --- | --- | --- |
| `GET` | `/api/admin/users` | 用户列表（分页 + 搜索 + 封禁筛选） | P0 |
| `GET` | `/api/admin/users/:userId` | 用户详情 + 内容统计 + 会话列表（脱敏） | P0 |
| `POST` | `/api/admin/users/:userId/ban` | 封禁（reason、可选 expiresAt） | P0 |
| `POST` | `/api/admin/users/:userId/unban` | 解封 | P0 |
| `POST` | `/api/admin/users/:userId/revoke-sessions` | 撤销全部会话 | P0 |
| `POST` | `/api/admin/users/:userId/reset-password` | 设置临时密码并撤销会话 | P0 |

对自身执行 ban/reset-password/revoke-sessions 返回 422 `INVALID_STATE`。

### 8.3 内容管理

| Method | Endpoint | 用途 | 优先级 |
| --- | --- | --- | --- |
| `GET` | `/api/admin/albums` | 跨用户 Album 列表（userId 筛选、includeDeleted） | P1 |
| `GET` | `/api/admin/moments` | 按 albumId 列 Moment（includeDeleted） | P1 |
| `GET` | `/api/admin/assets` | 按 momentId 列 Asset（includeDeleted） | P1 |
| `POST` | `/api/admin/assets/access-urls` | admin 级批量签发缩略图/原图 URL | P1 |
| `DELETE` | `/api/admin/albums/:albumId` | 软删 Album（复用用户侧删除链路） | P1 |
| `DELETE` | `/api/admin/moments/:momentId` | 软删 Moment | P1 |
| `DELETE` | `/api/admin/assets/:assetId` | 软删 Asset | P1 |
| `POST` | `/api/admin/albums/:albumId/restore` | 恢复（物理清理未完成时） | P1 |
| `POST` | `/api/admin/moments/:momentId/restore` | 恢复 | P1 |
| `POST` | `/api/admin/assets/:assetId/restore` | 恢复 | P1 |

### 8.4 清理与对账

| Method | Endpoint | 用途 | 优先级 |
| --- | --- | --- | --- |
| `GET` | `/api/admin/deletion-jobs` | 任务列表（status 筛选、分页） | P0 |
| `POST` | `/api/admin/deletion-jobs/:jobId/retry` | failed → pending 重置重试 | P0 |
| `POST` | `/api/admin/storage/reconcile` | 孤儿扫描（分页 cursor，只读） | P1 |
| `POST` | `/api/admin/storage/orphans/enqueue` | 勾选孤儿入队清理（24h 护栏） | P1 |

### 8.5 审计

| Method | Endpoint | 用途 | 优先级 |
| --- | --- | --- | --- |
| `GET` | `/api/admin/audit-logs` | 审计查询（action/目标/时间筛选，分页） | P0 |

### 8.6 发布记录

| Method | Endpoint | 用途 | 优先级 |
| --- | --- | --- | --- |
| `GET` | `/api/admin/deployments` | 更新日志时间线（分页，倒序） | P1 |

## 9. 数据模型变更

> 按项目红线：以下 schema 变更（含 auth 插件字段）需在 PRD 评审通过后实施；schema 改动与其生成的 migration 在**同一个 commit**；已生成的 migration 永不回改。

### 9.1 Better Auth 生成表（`pnpm auth:generate`）

`user` 表新增 `role`、`banned`、`banReason`、`banExpires`（以插件实际生成为准，不手写）。

### 9.2 业务表（`db/schema.ts`）

**`admin_audit_logs`** — 审计日志，append-only：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | text PK | |
| actorUserId | text notNull | 操作者 |
| action | text notNull | 如 `user.ban`、`asset.delete`、`job.retry`、`orphan.enqueue` |
| targetType | text notNull | `user` / `album` / `moment` / `asset` / `deletion_job` / `storage` |
| targetId | text | 目标 ID（storage 类可空） |
| detail | text | JSON 文本，脱敏后的参数与结果摘要 |
| createdAt | integer notNull | 毫秒时间戳 |

索引：`(action, createdAt)`、`(targetType, targetId)`。无更新/删除接口，故不设 `deletedAt`（对"业务表一律软删"约定的**显式例外**，随本 PRD 评审一并确认；保留策略 V2 再议）。

**`cleanup_runs`** — cron 运行历史：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | text PK | |
| startedAt / finishedAt | integer notNull | 毫秒 |
| status | text enum | `ok` / `partial` / `failed` |
| stats | text notNull | JSON：五个清理阶段各自处理/失败计数 |
| errorSummary | text | 截断后的错误摘要（脱敏） |

由 `runCleanup` 收尾写入；保留最近 90 天，过期行纳入现有 `purgeExpiredRows` 清理。此表为运行记录而非业务实体，同样不设 `deletedAt`（例外同上）。

**`deployments`** — 发布历史（更新日志数据源）：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | text PK | |
| version | text notNull | `package.json` 的版本号，如 `0.1.10` |
| workerVersionId | text | Cloudflare 返回的 Worker Version ID |
| deployedAt | integer notNull | 毫秒 |
| headSha | text | 本次部署对应的 git HEAD，作为下次计算提交区间的基线 |
| commits | text notNull | JSON：`{ sha, shortSha, subject, type, author, committedAt }[]` |

索引：`(deployedAt)`。由 `scripts/release.mjs` 写入，Worker 只读，故无写接口、无 `deletedAt`。

## 10. 实现约束（评审即约定）

1. **分层**：admin 路由薄壳（parse → schema → service → envelope）；业务在 `worker/services/admin/` 下新建 admin-scoped service，**不复用** `permission.service.ts` 的 ownership 函数做跨用户访问；但删除/恢复必须复用既有软删与清理入队服务，不写平行实现。
2. **导入边界**：`src/admin/` 与主站同规——只允许 `@/*` 与 `@shared/*`；不得 import worker/db 代码。
3. **校验**：admin 接口的 Zod schema 放 `shared/schemas/admin/`，前后端共用一套。
4. **D1**：无交互事务；多写操作（业务变更 + 审计）走 `runBatch`；所有常规查询过滤 `isNull(deletedAt)`，仅 `includeDeleted` 显式开启时例外。
5. **错误码**：只用 §9 固定表；恢复不可用 → 422 `INVALID_STATE`；非 admin → 404；对象存储抖动 → 503 `STORAGE_UNAVAILABLE`。
6. **前端**：token 类 + `cn()` + `components/ui` 原语；Query 默认值不改动；admin 页面不触碰主站 Zustand store。
7. **主站零回归**：主站 bundle 不得包含 admin 代码（构建产物检查）；主站 host 上 `/api/admin/*` 与 admin 页面路径均 404。
8. **验证**：每个里程碑完成后 `pnpm typecheck && pnpm lint && pnpm test`，涉及 worker 入口/构建配置的里程碑加跑 `pnpm build`；新增 Zod schema 边界与纯函数测试与代码同目录。
9. **部署**：`wrangler deploy`、`db:migrate:remote`、首个 admin 提权语句、Access 控制台配置均为生产操作，逐项需站长明确指令。

## 11. 里程碑

| 里程碑 | 内容 | 出口条件 | 状态 |
| --- | --- | --- | --- |
| M1（P0 基建） | 子域路由 + Host 分流、admin.html 多页入口、auth 插件 + migration、requireAdmin、限流、审计写入、Access 配置、首个 admin 引导 | 非 admin 全 404；admin 可登录空壳后台；审计落库 | 已上线；首个 admin 已提权，Access 待控制台配置 |
| M2（P0 功能） | 概览、用户管理、清理任务监控（含 cleanup_runs）、审计查询页 | 场景 A/B/C/F 全流程可走通 | 代码完成，本机验证 |
| M3（P1） | 内容管理（浏览/预览/软删/恢复）、存储对账 | 场景 D/E 全流程可走通；恢复竞态返回 422 | 代码完成，本机验证 |
| M4（P2） | 系统信息页、收尾验收 | 全场景验收记录归档 | 完成，见实施记录 |

## 12. 待确认问题

| # | 问题 | 状态 | 结论 / 建议 |
| --- | --- | --- | --- |
| 1 | `admin_audit_logs` / `cleanup_runs` 不设 `deletedAt` 的约定例外（§9.2） | 建议接受，待确认 | 审计的价值在 append-only，可软删的审计等于没有审计；`cleanup_runs` 是运行遥测，已有 90 天 purge。软删约定保护的是用户数据，这两张表不属于用户数据 |
| 2 | 未登录访问 `/api/admin/*` 返回 401 而非 404（§7.2） | 建议保持，待确认 | 未登录请求在边缘已被 Access 拦截，到不了 Worker；404 隐藏存在性只需覆盖已登录非 admin 场景。保持 401 与 §9 全站口径一致，中间件无特例 |
| 3 | 管理台限流 60 次/60 秒（§7.4） | 建议保持，待确认 | 最重操作孤儿扫描一轮约二三十个请求，概览页并行 4~5 个接口，单人使用余量充足；触发限流即为异常信号 |
| 4 | 趋势图不引入图表库，CSS/SVG 简绘（§5.1） | 建议接受，待确认 | 仅两条 30 天序列，SVG 柱状图成本极低；新增图表依赖需过红线审批且增大 admin chunk，V2 视需要再批 |
| 5 | 首个 admin 账号邮箱 | **已确认** | suxin.l@qq.com（见 §7.3） |

## 13. 验收标准（摘要）

- 主站功能与产物零回归；主站 host 访问 admin 路径/接口均 404。
- 非 admin 账号（即使通过 Access）调用任何 `/api/admin/*` 均 404，且无信息泄露。
- 每个写操作在 `admin_audit_logs` 有对应记录，detail 无敏感信息。
- 封禁后目标用户现有会话立即失效、无法登录；解封后恢复。
- 软删走既有清理链路产生任务；物理清理完成前恢复成功、完成后恢复返回 422。
- 孤儿入队仅接受 lastModified > 24h 的对象；重复入队被唯一约束拒绝且返回 409。
- 全部验证命令真实执行并通过，结果记录于实施记录文档。