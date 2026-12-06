# 账号注销方案（V2.0 iOS §6.4 · 待评审）

> 状态：草案，等待后端评审与批准
> 范围：Worker + D1 + R2 + iOS 客户端
> 关联文档：`docs/prd/V2.0-iOS/PRD.md` §6.4、`docs/prd/V1.0/Technical-Spec.md` §9 错误码、`docs/legal/隐私政策.md` 7.5、`docs/legal/用户协议.md` 9.4

## 1. 目标与约束

- App Store 规则：提供注册就必须提供 App 内注销，这是上架硬门槛。
- 注销后账号及其相册、瞬间、照片**不可恢复**，与用户协议 9.4 一致。
- 数据删除应在 7 个工作日内完成（隐私政策 7.5），实际执行目标是请求后 **10 分钟内**清完内容、当个 tick 内删账号。
- 现有基础设施必须复用、不新开删除通道：
  - 业务表软删除 + `trash_root_id` 回收站语义；
  - `storage_deletion_jobs` 队列表 + `processDeletionJobs` 清 R2；
  - `*/10 * * * *` 的 cron（`worker/jobs/cleanup.ts`）与 `cleanup_runs` 可观测性。
- 约束：`db/auth-schema.ts` 由 Better Auth CLI 生成，**不得手改**，所以注销状态不能加在 `user` 表上。

## 2. 方案比选

| 方案 | 做法 | 问题 |
| --- | --- | --- |
| A. 请求内同步级联 | `POST /api/account/delete` 里直接删 R2 对象 + D1 行 | R2 删除是网络 IO，几十上百个对象必然超 Worker 时间/子请求限制；失败半途会让账号处于删一半的坏状态 |
| B. 标记 + 复用清理管线（推荐） | 请求内只做鉴权、吊销会话、落一条删除请求；内容清理由 cron 分批完成 | 需要新增一张状态表和一个 cleanup stage，但风险最小、可重试、可观测 |
| C. 7 天冷静期 | 请求后进入“待注销”，期间可登录撤销 | 与“注销后不可恢复”的对外表述冲突，且 App Store 不要求冷静期；如产品需要，B 方案加一个 `cancel` 接口即可扩展 |

推荐 **B**：请求立即生效（账号马上不能登录、内容不再可见），物理清理由 cron 在 1–2 个 tick 内完成。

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
  requestedVia: text("requested_via", { enum: ["password", "otp"] }).notNull(),
  attemptCount: integer("attempt_count").notNull().default(0),
  lastError: text("last_error"),
  finishedAt: integer("finished_at"),
});
```

需要一次 Drizzle 迁移（`pnpm db:generate`）。`user` 行在流程最后一步才物理删除，因此“账号不存在”与“清理未完成”可以区分。

## 4. 接口契约

### 4.1 发送注销验证码（仅无密码账号使用）

```
POST /api/account/delete/code
→ 200 { data: { sent: true, expiresIn: 600 } }
```

- 复用 Better Auth `emailOTP`，收件地址取会话里的邮箱，**不接受 body 传邮箱**。
- 走现有 `otp-quota` 中间件，与登录验证码共享频控。

### 4.2 提交注销

```
POST /api/account/delete
body: {
  confirmation: "注销账号",        // 防误触，必须精确匹配
  password?: string,              // 有密码的账号必填
  code?: string                   // 无密码账号必填（6 位）
}
→ 200 { data: { requestedAt, status: "pending" } }
```

- `userId` 只来自 `requireUser` 的会话（`c.get("user").id`），不从 body/query 读。
- 有密码：`auth.api.verifyPassword` 校验；无密码：校验 emailOTP。
- 成功后同一请求内：`auth.api.revokeSessions({ sessionToken })` 之外，直接删除该用户所有 `session` 行（Bearer 与 Cookie 都失效），删除 `account` 行里的密码凭据。
- 幂等：已存在 `account_deletions` 行时返回 202 与同一条记录，不重复写。
- 错误码沿用 §9：`VALIDATION_ERROR`（确认词/验证码错误）、`UNAUTHORIZED`（密码错）、`RATE_LIMITED`（验证码频控）、`CONFLICT`（管理员账号不允许自助注销，见 §9 决策点）。

## 5. 执行流程

### 5.1 请求内（毫秒级）

1. 校验确认词 + 二次认证。
2. `INSERT account_deletions(status=pending)`；已存在则直接返回。
3. 删除该用户全部 `session`；删除 `account` 中 `providerId='credential'` 的密码。
4. 写结构化日志：`{ event: "account.deletion.requested", userId, requestId }`。

### 5.2 Cron 新增 stage：`accountDeletion`（在 `deletionJobs` 之后）

每个 tick 取最多 3 个 `pending/cleaning` 请求，每个请求在一个 `runBatch` 里：

1. 该用户全部 `assets`（含已删除）→ 为 `originalKey`、`thumbnailKey` 写 `storage_deletion_jobs`（`on conflict do nothing`）→ `assets.status='deleting'`。
2. 硬删 `moments`、`albums`（账号已无回收站语义）、`user_preferences`。
3. 标记 `account_deletions.status='cleaning'`。
4. 下一个 tick：确认该用户已无 `assets` 行、且 `storage_deletion_jobs` 中按其 `asset_id` 无未完成项 → 物理删除 `user`、`account`、`session`、`verification` → `status='done'`，写 `finishedAt`。

失败：`attemptCount+1`、写 `lastError`，`nextAttemptAt` 指数退避（与 `storage_deletion_jobs` 一致的 1/5/15 分钟），保持 `cleaning` 状态重试；连续失败超过 5 次仍保留行，等人工在管理台处理，绝不静默丢请求。

`cleanup_runs.stats` 增加 `accountDeletion: { processed, failed }`，管理台可直接看到积压。

### 5.3 与既有流程的交叉

- 正在上传的资产：`ImportRecord` 只在设备上；服务端 `pending/uploading` 资产照常进删除队列，客户端后续请求会因会话失效返回 401。
- 回收站里的内容：随账号一并删除，不额外保留 7 天。
- `featured_album_id` 等偏好随 `user_preferences` 删除。

## 6. iOS 客户端（依赖 §4 接口）

入口：设置 → 账号 → 「注销账号」（destructive）。

1. 说明页：列出删除范围（账号、相册、瞬间、照片、偏好），写明不可恢复、7 个工作日内完成，滚动到底才点亮按钮。
2. 二次确认：输入确认短语「注销账号」；有密码填密码，无密码点「发送验证码」并填 6 位码（60 秒倒计时，错误提示沿用登录页文案）。
3. 成功：清 Keychain token、`ImagePipeline.reset()`、`OfflineCache.clear()`、SwiftData 导入队列（`ImportStore` 全表删除 + 暂存文件删除）、切到登录页。
4. 失败：留在设置页并显示服务端消息，不清本地状态、不登出。
5. 接口未上线前，入口隐藏（按 `GET /api/settings/security` 类似的 capability 字段判断，不硬编码版本号）。

## 7. 安全与合规

- 只允许注销本人账号；管理员账号走管理台停用（`admin` 插件 `banUser`），避免唯一管理员把自己删掉。
- 注销需要二次认证，防止 Bearer token 泄露后被直接毁号。
- 日志与错误响应不含邮箱、密码、验证码、R2 密钥。
- 备份与日志：D1 时间点恢复副本、Worker 日志按平台保留策略到期覆盖，与隐私政策“备份周期内被覆盖”表述一致。

## 8. 测试计划

- 单测：`accountDeletions` 状态机、退避计算、`on conflict` 去重。
- 集成（本地 `pnpm dev` + D1/R2 直查）：
  1. 带密码账号：请求 → 会话立即失效（旧 token 401）→ 1–2 个 cron tick 后 assets/albums/moments 空、R2 对象 HEAD 404、`user` 行消失。
  2. 无密码账号：验证码路径；错误码、过期码各一次。
  3. 幂等：连续两次请求只落一条记录。
  4. 并发：注销进行中该用户再发任何业务请求应 401。
  5. 失败注入：让 `storage_deletion_jobs` 一条失败，确认退避与 `lastError` 记录、最终收敛。
- iOS：模拟器走完说明页 → 密码 → 成功 → 回到登录页且 Keychain 为空；再启动不再恢复会话。

## 9. 待确认的决策点

1. **是否要冷静期**：推荐不要（与“不可恢复”一致）；若要，B 方案加 `POST /api/account/delete/cancel`，冷静期 7 天，期间账号冻结不可登录。
2. **无密码账号的注销凭据**：本方案用邮箱验证码（推荐）；备选是强制先设密码。
3. **管理员账号**：是否允许自助注销（推荐禁止，须先在管理台移交/降级）。

## 10. 工作量与风险

| 项 | 估计 |
| --- | --- |
| 迁移 + `accountDeletions` 服务 + 路由 | 0.5 天 |
| cron stage + 级联 + 管理台可见性 | 0.5 天 |
| iOS 说明页 / 二次认证 / 本地清理 | 0.5–1 天 |
| 集成测试与文档同步 | 0.5 天 |

主要风险：Better Auth 表手工删除的边界（`user`/`account`/`session`/`verification` 的删除顺序）、R2 删除积压导致“账号已删、对象残留”的时间窗。前者靠端到端集成测试覆盖，后者靠 `storage_deletion_jobs` 的幂等重试收敛，且账号删除完成前不把 `status` 置 `done`。
