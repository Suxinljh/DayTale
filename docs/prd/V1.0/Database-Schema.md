# DayTale V1.0 — Database Schema

> 产品：DayTale  
> 文档：Database-Schema  
> 版本：1.0  
> 数据库：Cloudflare D1（SQLite）  
> ORM：Drizzle ORM  
> 状态：Implementation baseline

## 1. 设计目标

本文定义 DayTale V1.0 的业务数据模型、字段、关联、索引、数据生命周期与迁移边界。

数据模型需要支持：

- 一个用户拥有多个 Album。
- 一个 Album 包含多个 Moment。
- 一个 Moment 包含多张照片 Asset。
- 每个用户最多设置一个 Featured Album。
- Moment 先作为 Draft 创建，照片上传成功后才发布。
- 批量上传部分成功、失败重试和草稿恢复。
- R2 文件删除失败后可重试。
- 用户之间严格隔离。

V1.0 不建立多人共享、成员、邀请、评论、点赞等表。

## 2. 数据库与命名约定

### 2.1 数据库

- Cloudflare D1，SQLite dialect。
- 业务 Schema 使用 Drizzle ORM 管理。
- Better Auth 认证表由 Better Auth 自身的 D1 适配与迁移流程管理，不要重复放进业务 Drizzle schema。
- 所有业务表使用 snake_case。
- 所有主键使用应用端生成的随机字符串 ID（推荐 UUID v4 或同等强度随机 ID），不得使用可枚举的自增 ID 作为公开资源 ID。

### 2.2 时间字段

统一约定：

- `created_at`、`updated_at`、`deleted_at`、`taken_at` 使用 Unix epoch milliseconds（INTEGER）。
- `event_date` 使用 `YYYY-MM-DD`（TEXT），表示用户选择的日历日期，不表示 UTC 时间点。
- API 层将毫秒时间戳序列化为 ISO 8601 字符串；`event_date` 保持日期字符串。

### 2.3 软删除与回收站

Album、Moment、Asset 使用 `deleted_at` 或状态字段表达逻辑删除。逻辑删除与 R2 对象物理删除分离。

用户删除默认移入回收站：`deleted_at` 记录删除时间，`trash_root_id` 标记删除根（根为自身 id，级联子项为根 id），status 保留原值；保留期（默认 7 天）内可整根恢复。永久清理时清空 `trash_root_id`、置 status `deleting` 并建立 R2 清理任务。`trash_root_id IS NULL` 的软删行（历史数据或已清理）不出现在回收站。

默认业务查询必须过滤：

- `albums.deleted_at IS NULL`
- `moments.deleted_at IS NULL` 且 `status = 'active'`（除草稿管理接口）
- `assets.deleted_at IS NULL` 且 `status = 'ready'`（普通照片展示）

## 3. 核心实体关系

```text
Better Auth User
   │ 1
   │
   ├────────── N albums
   │               │ 1
   │               └──────── N moments
   │                             │ 1
   │                             └──────── N assets
   │
   └────────── 1 user_preferences
                         │
                         └── featured_album_id → albums.id

assets.original_key / assets.thumbnail_key
       │
       └── R2 object keys（对象本体不在 D1）

storage_deletion_jobs
       └── 待清理 R2 object keys
```

## 4. 表清单

| 表 | 用途 | 维护方 |
|---|---|---|
| `user` | Better Auth 用户表 | Better Auth |
| `session` | Better Auth 会话 | Better Auth |
| `account` | Better Auth 账户 | Better Auth |
| `verification` | Better Auth 验证信息 | Better Auth |
| `albums` | 相册 | DayTale |
| `moments` | 时刻 | DayTale |
| `assets` | 照片文件元数据 | DayTale |
| `user_preferences` | 用户偏好和精选相册 | DayTale |
| `storage_deletion_jobs` | R2 对象删除任务 | DayTale |

Better Auth 具体表结构以所锁定版本生成的官方 Schema 为准。不要手工猜测或复制过时字段定义。

## 5. 业务表字段定义

## 5.1 `albums`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | TEXT | 是 | 主键，随机 ID |
| `user_id` | TEXT | 是 | 所有者，关联 Better Auth user.id |
| `title` | TEXT | 是 | 相册标题 |
| `description` | TEXT | 否 | 相册描述 |
| `cover_asset_id` | TEXT | 否 | 相册封面 Asset ID，服务层校验归属 |
| `created_at` | INTEGER | 是 | 创建时间，毫秒 |
| `updated_at` | INTEGER | 是 | 更新时间，毫秒 |
| `deleted_at` | INTEGER | 否 | 逻辑删除时间 |
| `trash_root_id` | TEXT | 否 | 回收站标记：删除根为自身 id，级联子项为根 id；NULL 表示不在回收站 |

约束：

- `title` 去除首尾空格后不能为空。
- `user_id` 必须有效。
- 一个 Album 的 `cover_asset_id` 必须属于该 Album 下某个有效 Moment 的 Asset。
- 删除 Album 时清空用户的 `featured_album_id`（如指向该相册）。
- 用户删除 Album 时整棵内容树移入回收站（写 `deleted_at` + `trash_root_id`，保留 status）；永久清理时才建立 R2 清理任务。

## 5.2 `moments`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | TEXT | 是 | 主键 |
| `album_id` | TEXT | 是 | 所属 Album |
| `title` | TEXT | 是 | Moment 标题 |
| `description` | TEXT | 否 | 事件描述 |
| `event_date` | TEXT | 是 | 事件日期，YYYY-MM-DD |
| `cover_asset_id` | TEXT | 否 | Moment 封面 Asset ID |
| `sort_order` | INTEGER | 是 | 同日期内的稳定排序值 |
| `status` | TEXT | 是 | `draft` / `active` / `deleting` |
| `created_at` | INTEGER | 是 | 创建时间，毫秒 |
| `updated_at` | INTEGER | 是 | 更新时间，毫秒 |
| `deleted_at` | INTEGER | 否 | 逻辑删除时间 |
| `trash_root_id` | TEXT | 否 | 回收站标记，语义同 `albums.trash_root_id` |

约束：

- `album_id` 必须指向当前用户拥有的有效 Album。
- `event_date` 必须是合法的 `YYYY-MM-DD` 日期。
- `draft` Moment 不出现在普通 Timeline 和统计中。
- `active` Moment 至少关联一张 `status = 'ready'` 且未删除的 Asset。由 Service 层在发布时校验。
- `cover_asset_id` 必须属于当前 Moment。
- Timeline 排序：`event_date ASC, sort_order ASC, created_at ASC, id ASC`。

## 5.3 `assets`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | TEXT | 是 | 主键，随机 Asset ID |
| `moment_id` | TEXT | 是 | 所属 Moment，包括 Draft Moment |
| `original_key` | TEXT | 是 | R2 原图 Object Key |
| `thumbnail_key` | TEXT | 否 | R2 缩略图 Object Key |
| `filename` | TEXT | 是 | 用户原始文件名，仅作为展示元数据 |
| `mime_type` | TEXT | 是 | 验证后的 MIME 类型 |
| `size` | INTEGER | 是 | 原图字节数 |
| `width` | INTEGER | 否 | 图片宽度 |
| `height` | INTEGER | 否 | 图片高度 |
| `taken_at` | INTEGER | 否 | 可读取的 EXIF 拍摄时间，毫秒 |
| `sort_order` | INTEGER | 是 | Moment 内的显示顺序 |
| `status` | TEXT | 是 | `pending` / `uploading` / `ready` / `failed` / `deleting` / `deleted` |
| `thumbnail_status` | TEXT | 是 | `pending` / `ready` / `unavailable` / `failed` |
| `upload_attempts` | INTEGER | 是 | 上传尝试次数 |
| `last_error` | TEXT | 否 | 最近一次可公开给用户的错误摘要，不保存敏感凭据 |
| `created_at` | INTEGER | 是 | 创建时间，毫秒 |
| `updated_at` | INTEGER | 是 | 更新时间，毫秒 |
| `deleted_at` | INTEGER | 否 | 逻辑删除时间 |
| `trash_root_id` | TEXT | 否 | 回收站标记，语义同 `albums.trash_root_id` |

约束：

- 每个 Asset 必须归属一个 Moment。
- `original_key` 由 Worker 生成，客户端不能指定任意 Object Key。
- Asset 只有在原图通过服务端对象存在性及元数据检查后才能变为 `ready`。
- 缩略图失败不应删除已成功上传的原图；允许使用原图降级展示或重新生成缩略图。
- 普通 Gallery 只展示 `ready` Asset。
- `status = 'failed'` 可重试；重试使用新的上传授权或确认原对象是否已完整存在。

## 5.4 `user_preferences`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `user_id` | TEXT | 是 | 主键，关联 Better Auth user.id |
| `featured_album_id` | TEXT | 否 | 当前精选相册 |
| `photo_layout` | TEXT | 是 | 瞬间照片默认布局：`grid` / `timeline`，默认 `grid` |
| `created_at` | INTEGER | 是 | 创建时间，毫秒 |
| `updated_at` | INTEGER | 是 | 更新时间，毫秒 |

约束：

- 每个用户最多一条偏好记录。
- `featured_album_id` 必须属于同一个 `user_id` 且未删除。
- SQLite 外键无法单独表达“该 Album 属于同一个 user_id”这一跨表业务约束，必须在 Service 层校验。
- 删除精选 Album 时，必须将引用设为 NULL。
- `photo_layout` 是账号级默认布局；瞬间页面的临时切换只存在于客户端，不写回该字段。

## 5.5 `storage_deletion_jobs`

该表用于 D1 与 R2 删除解耦。R2 物理删除失败时，任务可以重试，不会丢失待清理对象列表。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | TEXT | 是 | 主键 |
| `object_key` | TEXT | 是 | 待删除的 R2 Object Key |
| `asset_id` | TEXT | 否 | 关联 Asset ID，便于排查 |
| `status` | TEXT | 是 | `pending` / `processing` / `failed` / `done` |
| `attempt_count` | INTEGER | 是 | 尝试次数 |
| `next_attempt_at` | INTEGER | 是 | 下次可重试时间，毫秒 |
| `last_error` | TEXT | 否 | 最近一次错误摘要 |
| `created_at` | INTEGER | 是 | 创建时间，毫秒 |
| `updated_at` | INTEGER | 是 | 更新时间，毫秒 |
| `completed_at` | INTEGER | 否 | 完成时间，毫秒 |

约束：

- `object_key` 必须是服务端创建的 Key。
- 一个 Asset 通常对应两条任务：原图和缩略图；如果无缩略图则只创建原图任务。
- 删除操作必须先在 D1 中写入删除状态和任务，再执行 R2 清理。
- 清理过程必须幂等：对象不存在视为已完成。

## 6. 推荐 SQLite DDL

以下 SQL 是业务表基线。Better Auth 表应通过其官方 CLI / Schema 生成与迁移流程单独维护。

```sql
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS albums (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
  description TEXT,
  cover_asset_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  trash_root_id TEXT,
  FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS moments (
  id TEXT PRIMARY KEY NOT NULL,
  album_id TEXT NOT NULL,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
  description TEXT,
  event_date TEXT NOT NULL,
  cover_asset_id TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'active', 'deleting')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  trash_root_id TEXT,
  FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY NOT NULL,
  moment_id TEXT NOT NULL,
  original_key TEXT NOT NULL UNIQUE,
  thumbnail_key TEXT UNIQUE,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size INTEGER NOT NULL CHECK (size > 0),
  width INTEGER,
  height INTEGER,
  taken_at INTEGER,
  sort_order INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'uploading', 'ready', 'failed', 'deleting', 'deleted')),
  thumbnail_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (thumbnail_status IN ('pending', 'ready', 'unavailable', 'failed')),
  upload_attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  trash_root_id TEXT,
  FOREIGN KEY (moment_id) REFERENCES moments(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS user_preferences (
  user_id TEXT PRIMARY KEY NOT NULL,
  featured_album_id TEXT,
  photo_layout TEXT NOT NULL DEFAULT 'grid'
    CHECK (photo_layout IN ('grid', 'timeline')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE,
  FOREIGN KEY (featured_album_id) REFERENCES albums(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS storage_deletion_jobs (
  id TEXT PRIMARY KEY NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  asset_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'failed', 'done')),
  attempt_count INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL,
  last_error TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  completed_at INTEGER,
  FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_albums_user_updated
  ON albums(user_id, deleted_at, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_moments_album_timeline
  ON moments(album_id, status, deleted_at, event_date ASC, sort_order ASC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_assets_moment_order
  ON assets(moment_id, status, deleted_at, sort_order ASC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_moments_trash_root
  ON moments(trash_root_id);

CREATE INDEX IF NOT EXISTS idx_assets_trash_root
  ON assets(trash_root_id);

CREATE INDEX IF NOT EXISTS idx_storage_jobs_due
  ON storage_deletion_jobs(status, next_attempt_at);

CREATE INDEX IF NOT EXISTS idx_storage_jobs_asset
  ON storage_deletion_jobs(asset_id);
```

注意：若 Better Auth 使用不同的认证表命名配置，需要相应调整外键目标；迁移前先确认 Better Auth 最终生成的表名。

## 7. 关键完整性规则

部分规则无法只靠简单 CHECK / FOREIGN KEY 完整表达，必须由 Service 层执行。

### 7.1 Asset 与 Album 归属

读取或修改 Asset 时，服务端必须验证链路：

`asset → moment → album → user_id = currentUser.id`

不要接受客户端传入的 `user_id` 作为授权依据。

### 7.2 Cover 归属

- Album 的封面 Asset 必须属于该 Album 内任意一个有效 Moment。
- Moment 的封面 Asset 必须属于当前 Moment。
- 设置封面时验证资源状态为 `ready`。

### 7.3 Moment 发布

发布 Moment 的服务必须检查至少有一个有效 Asset：

```sql
SELECT COUNT(*)
FROM assets
WHERE moment_id = ?
  AND status = 'ready'
  AND deleted_at IS NULL;
```

计数大于 0 才允许从 `draft` 更新为 `active`。

### 7.4 统计口径

默认实时聚合，不在 V1.0 维护冗余计数器：

- Album Count：用户未删除的 Album 数。
- Moment Count：用户所有未删除 Album 下 `active` 且未删除的 Moment 数。
- Photo Count：上述 Moment 下 `ready` 且未删除的 Asset 数。
- 单 Album 统计也采用同一口径。

如后续性能证明需要物化统计，再增加冗余计数器及一致性维护机制。

## 8. 索引与查询建议

主要查询：

1. 用户的 Album 列表：`user_id + deleted_at + updated_at`。
2. Album Timeline：`album_id + status + deleted_at + event_date + sort_order`。
3. Moment Gallery：`moment_id + status + deleted_at + sort_order`。
4. 到期的 R2 删除任务：`status + next_attempt_at`。

列表统一使用稳定排序。数据量增大后采用基于最后一条排序键的游标分页，不使用大偏移量分页作为长期方案。

## 9. Moment / Photo 状态机

### 9.1 Moment

```text
Draft
  ├── 至少一张 ready Asset → Active
  ├── 用户取消 → Deleting
  └── 删除 → Deleting

Active
  └── 删除 → Deleting

Deleting
  └── 清理完成 → 逻辑删除完成
```

Draft 不出现在 Featured、Album Timeline 或正常统计中。用户可以在草稿入口恢复未完成的创建流程。

### 9.2 Asset

```text
Pending → Uploading → Ready
    │         │          │
    └──────→ Failed      └──→ Deleting → Deleted
              │
              └── Retry → Uploading
```

`thumbnail_status` 独立于原图状态。原图 `ready` 但缩略图失败时，照片仍可用；前端使用原图降级或提供重新生成缩略图能力。

## 10. 上传流程的数据写入

推荐流程：

1. 用户提交 Moment 基本信息。
2. Worker 创建 `status = 'draft'` 的 Moment。
3. 用户选择照片；Worker 为每张照片创建 Asset 记录，状态 `pending`，并生成服务端 R2 Key。
4. Worker 签发原图与缩略图的 PUT URL。
5. 浏览器上传原图及缩略图。
6. 浏览器逐个通知 Worker 上传完成。
7. Worker 使用 R2 HEAD / 元数据检查对象存在、大小、Content-Type 与预期一致，再将 Asset 更新为 `ready`。
8. 用户确认发布；Worker 检查至少一个 ready Asset，将 Moment 更新为 `active`。
9. 若批量上传部分失败，成功 Asset 保留，失败 Asset 可单独重试或移除。

本地尚未上传的 File 对象不保证在关闭浏览器后保留。草稿记录和已上传文件可恢复；失败文件需要用户重新选择。

## 11. 删除流程与 R2 清理

D1 与 R2 不共享事务。禁止假设数据库事务可以回滚 R2 对象操作。

删除流程：

1. 在 D1 的一次 `batch()` 中更新相关记录为删除状态 / 设置 `deleted_at`，并为每个 R2 Object Key 插入 `storage_deletion_jobs`。
2. Worker 或 Scheduled Handler 读取到期任务。
3. 调用 R2 删除对象。
4. 删除成功或对象不存在：任务标记 `done`。
5. 删除失败：记录错误、增加尝试次数、按退避策略设置 `next_attempt_at`。
6. 所有对象清理完成后，完成相应业务删除收尾。

建议指数退避并设置最大重试间隔；失败任务保留供排查，不要静默丢弃。

V1.0 不强制引入 Queues。可使用 Cloudflare Worker Cron Trigger 定期处理待清理任务。若任务量未来明显增加，再引入 Queues。

## 12. Drizzle 与 Better Auth 迁移边界

- Better Auth 原生 D1 适配器管理认证表。
- Drizzle 只管理 DayTale 业务表。
- 两套迁移必须分别维护、按固定顺序执行。
- 不要让 Drizzle migrations 和 Better Auth CLI 同时管理同一张认证表。
- 上线前在开发 D1 验证完整迁移，再执行生产迁移。
- 迁移脚本应可追踪、可重复验证，不允许直接在生产库手工改表后不补迁移文件。

## 13. 备份与数据维护

- 定期验证 D1 备份和恢复流程。
- 生产环境保留迁移历史。
- R2 资源清理任务必须可查询、可重试。
- 定期扫描过期 Draft、无引用 Asset 和无引用 R2 对象。
- 对象清理前必须通过服务端数据库关系确认，禁止直接按客户端传入前缀批量删除。

## 14. 数据库验收清单

- [ ] 一个用户可以创建多个 Album。
- [ ] Album 只能读取自己的数据。
- [ ] 一个 Album 可以包含多个 Moment。
- [ ] 一个 Moment 可以关联多张 Asset。
- [ ] Draft Moment 不进入普通 Timeline 和统计。
- [ ] 没有 ready Asset 时不能发布 Moment。
- [ ] 原图上传成功但缩略图失败时，不丢失原图。
- [ ] Featured Album 必须属于当前用户。
- [ ] 删除 Album / Moment / Asset 会创建对应 R2 清理任务。
- [ ] R2 删除失败可以重试。
- [ ] 统计口径一致，删除后统计正确。
- [ ] Better Auth 和 Drizzle 迁移职责不冲突。
- [ ] 多账号隔离测试通过。

## 15. 官方参考

- [Cloudflare D1 — Database API / batch](https://developers.cloudflare.com/d1/worker-api/d1-database/)
- [Drizzle ORM — Cloudflare D1](https://orm.drizzle.team/docs/sqlite/connect-cloudflare-d1)
- [Better Auth — Database](https://better-auth.com/docs/concepts/database)
- [Better Auth — Cloudflare D1 support](https://better-auth.com/blog/1-5)
