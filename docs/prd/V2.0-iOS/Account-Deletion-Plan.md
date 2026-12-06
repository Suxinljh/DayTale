# 账号注销方案（V2.0 iOS §6.4）

> 状态：后端已实施（2026-12-06，迁移 `0007`、`/api/account/delete`、cron `accountDeletion` stage）；iOS 注销入口待接入
> 范围：Worker + D1 + R2 + iOS 客户端
> 关联文档：`docs/prd/V2.0-iOS/PRD.md` §6.4、`docs/prd/V1.0/Technical-Spec.md` §9 错误码、`docs/legal/隐私政策.md` 7.5、`docs/legal/用户协议.md` 9.4

## 0. 已定决策（2026-12-06）

1. **不设冷静期**：提交即生效，账号立刻不能登录、内容立刻不可见，随后由 cron 完成物理删除。
2. **注销只认密码**：不提供邮箱验证码注销。没有密码的账号必须先设置密码；首次用验证码登录后引导设置密码，未设置密码前**不允许主动退出登录、不允许注销账号**。
3. **管理员账号禁止自助注销**：返回 403，提示走管理台停用与权限移交。

## 1. 目标与约束

- App Store 规则：提供注册就必须提供 App 内注销，这是上架硬门槛。
- 注销后账号及其相册、瞬间、照片**不可恢复**，与用户协议 9.4 一致。
- 数据删除应在 7 个工作日内完成（隐私政策 7.5），目标是在请求后 **10 分钟内**清完内容、1–2 个 cron tick 内删完账号。
- 复用现有基础设施，不新开删除通道：
  - 业务表软删除 + `trash_root_id` 回收站语义；
  - `storage_deletion_jobs` 队列表 + `processDeletionJobs` 清 R2；
  - `*/10 * * * *` 的 cron（`worker/jobs/cleanup.ts`）与 `cleanup_runs` 可观测性。
- `db/auth-schema.ts` 由 Better Auth CLI 生成，**不得手改**，注销状态不能加在 `user` 表上。

## 2. 方案比选

| 方案 | 做法 | 问题 |
| --- | --- | --- |
| A. 请求内同步级联 | 在 `POST /api/account/delete` 里直接删 R2 对象 + D1 行 | R2 删除是网络 IO，几十上百个对象必然超 Worker 时间/子请求限制；失败会留下“删一半的账号” |
| B. 标记 + 复用清理管线（采用） | 请求内只做鉴权、吊销会话、落一条删除请求；内容清理由 cron 分批完成 | 需要新增一张状态表和一个 cleanup stage，但风险最小、可重试、可观测 |

## 3. 数据模型

新增业务表（放 `db/schema.ts`，不碰 auth 表）：

```ts
export const accountDeletions = sqliteTable("account_deletions", {
  userId: text("user_id").primaryKey(),
  requestedAt: integer("requested_at").notNull(),
  /** pending → cleaning → done；失败保留 cleaning + lastError，下一 tick 重试 */
  status: text("status", { enum: ["pending", "cleaning", "done"] })
    .notNull()
    .default("pending"),
  attemptCount: integer("attempt_count").notNull().default(0),
  /** 0 = 立即可处理；失败后按 1/5/15 分钟退避写入此处 */
  nextAttemptAt: integer("next_attempt_at").notNull().default(0),
  lastError: text("last_error"),
  finishedAt: integer("finished_at"),
});
```

实现补充：`nextAttemptAt` 是 §5.2 退避重试所需的落点，方案初稿的字段列表里漏了它，实施时一并加进表与索引 `(status, next_attempt_at)`。

需要一次 Drizzle 迁移（`pnpm db:generate`）。`user` 行在流程最后一步才物理删除，因此“账号不存在”与“清理未完成”可以区分。

## 4. 接口契约

### 4.1 提交注销

```
POST /api/account/delete
body: {
  confirmation: "注销账号",   // 防误触，必须精确匹配
  password: string            // 当前登录密码，必填
}
→ 200 { data: { requestedAt, status: "pending" } }
```

- `userId` 只来自 `requireUser` 的会话（`c.get("user").id`），不从 body/query 读。
- 校验顺序：
  1. `confirmation` 不匹配 → `400 VALIDATION_ERROR`。
  2. 角色为 `admin` → `403 FORBIDDEN`（管理员须先在管理台停用/移交）。
  3. 账号无密码凭据（`account.providerId = 'credential'` 不存在）→ `422 INVALID_STATE`，`message` 引导先设置密码。
  4. 密码错误（`auth.api.verifyPassword`）→ `401 UNAUTHENTICATED`。
- 成功后同一请求内：
  1. `INSERT account_deletions(status=pending)`；已有记录则直接返回 202 与同一条，不重复写（幂等）。
  2. 删除该用户全部 `session` 行（Bearer 与 Cookie 同时失效），删除 `account` 中的密码凭据。
  3. 写结构化日志：`{ event: "account.deletion.requested", userId, requestId }`。

不提供撤销接口（无冷静期）。

## 5. 执行流程

### 5.1 请求内（毫秒级）

见 §4.1：鉴权 → 落记录 → 吊销会话与密码凭据 → 返回。

### 5.2 Cron 新增 stage：`accountDeletion`（在 `deletionJobs` 之后）

每个 tick 取最多 3 个 `pending/cleaning` 请求，每个请求在一个 `runBatch` 里：

1. 该用户全部 `assets`（含已删除）→ 为 `originalKey`、`thumbnailKey` 写 `storage_deletion_jobs`（`on conflict do nothing`）→ `assets.status='deleting'`。
2. 硬删 `moments`、`albums`（账号已无回收站语义）、`user_preferences`。
3. 标记 `account_deletions.status='cleaning'`。
4. 下一个 tick：确认该用户已无 `assets` 行、且 `storage_deletion_jobs` 中按其 `asset_id` 无未完成项 → 物理删除 `user`、`account`、`session`、`verification` → `status='done'`，写 `finishedAt`。

失败：`attemptCount+1`、写 `lastError`，`nextAttemptAt` 指数退避（1/5/15 分钟），保持 `cleaning` 重试；连续失败超过 5 次仍保留行，交管理台人工处理，不静默丢请求。

`cleanup_runs.stats` 增加 `accountDeletion: { processed, failed }`，管理台可直接看到积压。

### 5.3 与既有流程的交叉

- 正在上传的资产：`ImportRecord` 只在设备上；服务端 `pending/uploading` 资产照常进删除队列，客户端后续请求会因会话失效返回 401。
- 回收站里的内容：随账号一并删除，不额外保留 7 天。
- `featured_album_id` 等偏好随 `user_preferences` 删除。

## 6. iOS 客户端

### 6.1 密码是退出与注销的前置条件

- 验证码登录成功后，立即读取 `GET /api/settings/security`；`passwordSet == false` 时以不可跳过的方式弹出设置密码页（复用现有 `PasswordSheet` 的“设置密码”形态），成功后继续。
- `passwordSet == false` 期间：设置页的「退出登录」置灰，说明“设置密码后才能退出登录”；「注销账号」入口同样置灰。
- `passwordSet == true` 后：两个入口恢复，注销入口可见。

理由：注销只认密码，若允许在无密码状态下退出登录，用户会滞留在“无法证明身份、也无法注销”的状态。

### 6.2 注销流程

入口：设置 → 账号 → 「注销账号」（destructive）。

1. 说明页：列出删除范围（账号、相册、瞬间、照片、偏好），写明不可恢复、7 个工作日内完成，滚动到底才点亮按钮。
2. 二次确认：输入确认短语「注销账号」+ 当前密码；密码错误就地提示。
3. 成功：清 Keychain token、`ImagePipeline.reset()`、`OfflineCache.clear()`、SwiftData 导入队列（`ImportStore` 全表删除 + 暂存文件删除）、切到登录页。
4. 失败：留在设置页并显示服务端消息（`INVALID_STATE` 引导去设置密码，`FORBIDDEN` 提示管理员需走后台），不清本地状态、不登出。
5. 接口未上线前入口隐藏（按 capability 字段判断，不硬编码版本号）。

## 7. 安全与合规

- 只允许注销本人账号；管理员账号必须先在管理台停用（`admin` 插件 `banUser`）并移交权限。
- 注销需要当前密码，防止 Bearer token 泄露后被直接毁号。
- 日志与错误响应不含邮箱、密码、R2 密钥。
- 备份与日志：D1 时间点恢复副本、Worker 日志按平台保留策略到期覆盖，与隐私政策“备份周期内被覆盖”表述一致。

## 8. 测试计划

- 单测：`accountDeletions` 状态机、退避计算、`on conflict` 去重。
- 集成（本地 `pnpm dev` + D1/R2 直查）：
  1. 有密码账号：请求 → 会话立即失效（旧 token 401）→ 1–2 个 cron tick 后 assets/albums/moments 空、R2 对象 HEAD 404、`user` 行消失。
  2. 无密码账号：返回 422，设置密码后可注销。
  3. 管理员账号：返回 403。
  4. 幂等：连续两次请求只落一条记录。
  5. 并发：注销进行中该用户再发任何业务请求应 401。
  6. 失败注入：让 `storage_deletion_jobs` 一条失败，确认退避与 `lastError` 记录、最终收敛。
- iOS：模拟器走完说明页 → 密码 → 成功 → 回到登录页且 Keychain 为空；再启动不再恢复会话；无密码状态下退出登录/注销均不可用，设置密码后恢复。

## 9. 工作量与风险

| 项 | 估计 |
| --- | --- |
| 迁移 + `accountDeletions` 服务 + 路由 | 0.5 天 |
| cron stage + 级联 + 管理台可见性 | 0.5 天 |
| iOS 密码引导 + 注销流程 + 本地清理 | 1 天 |
| 集成测试与文档同步 | 0.5 天 |

主要风险：Better Auth 表手工删除的边界（`user`/`account`/`session`/`verification` 的删除顺序）、R2 删除积压导致“账号已删、对象残留”的时间窗。前者靠端到端集成测试覆盖，后者靠 `storage_deletion_jobs` 的幂等重试收敛，且账号删除完成前不把 `status` 置 `done`。

## 10. 实施记录（2026-12-06）

- 迁移 `db/migrations/0007_tired_mister_sinister.sql` 建 `account_deletions`。
- `worker/services/account-deletion.service.ts`：`requestAccountDeletion`（校验 → 落记录 → 吊销会话与密码凭据）+ `processAccountDeletions`（cron stage）。
- 路线：`POST /api/account/delete`（`worker/routes/account.ts`，挂 `/api/account`）。
- `cleanup_runs.stats.accountDeletion` 由 cron 框架自动记录 `processed / failed`。
- 本地实测（`wrangler dev --test-scheduled` + `/cdn-cgi/handler/scheduled`）：
  1. 错误确认短语 → 400；错误密码 → 401；正确 → 200 且旧 token 立刻 401。
  2. 3 个 tick 收敛：第一 tick 入队 R2 删除；第二 tick 清 R2 对象并删 assets 行；第三 tick 删 moments / albums / preferences / user / account / session → `done`。
  3. 事后 `wrangler r2 object get … --remote` 返回 key 不存在，D1 中该用户各表均为 0 行。
  4. 无密码账号 → 422；管理员账号 → 403。
- 一个 tick 内按 `ASSET_BATCH_SIZE = 100` 分批，账号内容多时自然跨多个 tick（每 tick 10 分钟），不阻塞 Worker。
