# DayTale V1.0 — Technical Specification

> 产品：DayTale  
> 文档：Technical-Spec  
> 版本：1.0  
> 运行平台：Cloudflare Workers  
> 状态：Implementation baseline

## 1. 技术目标

本文定义 DayTale V1.0 的应用架构、项目结构、认证、API、照片上传和访问、R2 生命周期、部署以及测试策略。

目标：

- 先交付响应式 Web，不建设原生 APP。
- 前端与后端共用一个 TypeScript 项目和同域部署。
- 业务 API 使用模块化单体，不拆微服务。
- D1 保存关系型业务数据，R2 保存文件对象。
- 浏览器直传 R2，避免 Worker 中转大文件。
- 所有私人照片默认私有，访问前必须完成业务授权。
- 关键写入可恢复，上传与删除流程支持部分失败。

## 2. 最终技术选型

### 2.1 前端

| 层级 | 选型 | 职责 |
|---|---|---|
| UI Framework | React 19 | UI 组件和页面 |
| Build | Vite | 开发、构建 |
| Language | TypeScript | 类型安全 |
| Styling | Tailwind CSS 4 | 样式系统 |
| UI Components | shadcn/ui | 基础交互组件 |
| Routing | React Router | SPA 路由 |
| Server State | TanStack Query | API 数据、缓存、更新 |
| Client State | Zustand | UI 状态、选中状态、Viewer 状态 |
| Forms | React Hook Form | 表单状态 |
| Validation | Zod | 输入与 Schema 校验 |

### 2.2 后端

| 层级 | 选型 | 职责 |
|---|---|---|
| Runtime | Cloudflare Workers | API 运行环境 |
| HTTP Framework | Hono | 路由和中间件 |
| Database | Cloudflare D1 | 用户业务数据 |
| ORM | Drizzle ORM | 业务数据库 Schema 和查询 |
| Authentication | Better Auth | 登录、Session、账号 |
| Object Storage | Cloudflare R2 | 原图、缩略图 |
| Validation | Zod | 请求参数和业务数据校验 |

### 2.3 暂不引入

V1.0 不需要：Durable Objects、Queues、KV、Redis、WebSocket、独立 PostgreSQL、独立图片服务器、原生 APP。

后台删除任务可先用 Worker Scheduled Trigger 定期处理，不为少量任务提前增加消息队列。

## 3. 部署架构

采用 Cloudflare Vite Plugin + Workers Static Assets + Hono API。

```text
Browser
  │
  │ https://daytale.example.com
  ▼
Cloudflare Worker
  ├── Static Assets
  │     └── React SPA（HTML / JS / CSS）
  │
  └── Hono API
        ├── Better Auth
        ├── Album Service
        ├── Moment Service
        ├── Photo Service
        ├── Permission / Ownership Checks
        └── Storage Cleanup Service
              │
              ├── D1
              └── R2
```

路由建议：

- 静态文件由 Workers Static Assets 提供。
- `/api/*` 交给 Hono。
- React SPA 未匹配静态资源的前端路径回退到 `index.html`。
- 前后端使用同一域名，减少 API CORS 和 Cookie 配置复杂度。

建议开发与生产使用不同的 Worker、D1、R2 Bucket 和认证密钥。

## 4. 项目目录建议

```text
daytale/
├── public/
├── src/                         # React 前端
│   ├── app/
│   │   ├── router/
│   │   ├── providers/
│   │   └── layouts/
│   ├── features/
│   │   ├── auth/
│   │   ├── featured/
│   │   ├── albums/
│   │   ├── moments/
│   │   ├── photos/
│   │   └── settings/
│   ├── components/
│   │   ├── ui/
│   │   ├── album/
│   │   ├── timeline/
│   │   ├── photo-gallery/
│   │   └── photo-viewer/
│   ├── lib/
│   ├── services/
│   │   ├── api-client.ts
│   │   └── upload-client.ts
│   ├── stores/
│   ├── hooks/
│   └── styles/
│
├── worker/                      # Cloudflare Worker / Hono
│   ├── index.ts
│   ├── routes/
│   │   ├── auth.ts
│   │   ├── albums.ts
│   │   ├── moments.ts
│   │   ├── photos.ts
│   │   └── settings.ts
│   ├── middleware/
│   │   ├── auth.ts
│   │   ├── error-handler.ts
│   │   └── request-id.ts
│   ├── services/
│   │   ├── album.service.ts
│   │   ├── moment.service.ts
│   │   ├── photo.service.ts
│   │   ├── permission.service.ts
│   │   └── storage-cleanup.service.ts
│   ├── storage/
│   │   ├── r2-client.ts
│   │   ├── presign.ts
│   │   └── object-keys.ts
│   ├── auth/
│   │   └── auth.ts
│   └── jobs/
│       └── cleanup.ts
│
├── db/
│   ├── schema.ts                 # Drizzle 业务 Schema
│   ├── client.ts
│   └── migrations/               # 业务表迁移
│
├── shared/
│   ├── schemas/                  # Zod 请求/响应 Schema
│   └── types/
│
├── tests/
├── drizzle.config.ts
├── vite.config.ts
├── wrangler.jsonc
├── package.json
└── tsconfig.json
```

可根据团队习惯调整目录，但必须保持 UI、API Route、Service、Storage Access 的职责边界。

## 5. 架构分层原则

### 5.1 Frontend

- Page 负责页面组合和路由参数。
- Feature 负责业务组件和交互。
- API Client 负责 HTTP 请求与响应类型。
- TanStack Query 管理服务端数据状态。
- Zustand 只保存跨组件 UI 状态，不重复缓存服务端实体。
- 表单使用 React Hook Form + Zod。

### 5.2 Backend

- Route：解析请求、调用验证、返回响应。
- Middleware：认证、请求 ID、错误处理。
- Service：业务规则和授权判断。
- Repository / DB：Drizzle 查询和持久化。
- Storage：R2 Object Key、签名 URL、对象存在性和删除。

不要在 Route 中堆积完整业务逻辑。所有关键权限校验必须在 Service 层或统一的授权函数中执行。

## 6. 环境与 Cloudflare Binding

建议 Worker 环境类型：

```ts
export interface Env {
  DB: D1Database;
  ALBUM_ASSETS: R2Bucket;
  BETTER_AUTH_SECRET: string;
  APP_BASE_URL: string;
  R2_ACCOUNT_ID: string;
  R2_ACCESS_KEY_ID: string;
  R2_SECRET_ACCESS_KEY: string;
  R2_BUCKET_NAME: string;
}
```

说明：

- `DB`：D1 Binding。
- `ALBUM_ASSETS`：R2 Worker Binding，用于 Worker 内部读取、删除、HEAD 等操作。
- R2 S3 凭据：用于生成预签名 PUT / GET URL；必须只存在于 Worker Secret / Environment，不进入前端。
- `APP_BASE_URL`：当前环境前端域名，用于 CORS Origin 白名单及认证配置。

`wrangler.jsonc` 应分别配置 development / production 的 D1、R2 绑定和兼容日期。具体结构以当前 Cloudflare Vite Plugin 与 Wrangler 版本文档为准。

## 7. 认证方案

使用 Better Auth。

建议：

- Better Auth 使用 D1 原生适配能力。
- 业务表由 Drizzle 管理。
- 两套迁移分开管理，避免重复管理认证表。
- Session Cookie 使用 HttpOnly、Secure（生产环境）、合理的 SameSite 策略。
- 前端使用 Better Auth React Client 获取会话状态。
- Hono `/api/*` 业务路由通过统一 middleware 获取当前用户。

关键约束：

1. 用户 ID 只能从验证后的 Session 获取，不能相信请求 Body 中的 `user_id`。
2. 创建 Album 时服务端写入 Session 用户 ID。
3. 查询和修改 Moment、Asset 时验证完整归属链。
4. 业务 API 未登录统一返回 `401`。
5. 资源不存在、已删除或不属于当前用户，按统一策略返回 `404`，避免泄露其他用户数据是否存在。

Better Auth 的具体配置必须按项目锁定版本的官方文档实现，不能把 Beta 文档的配置直接复制到稳定版本。

## 8. D1 / Drizzle 使用策略

- Drizzle 负责 `albums`、`moments`、`assets`、`user_preferences`、`storage_deletion_jobs`。
- Better Auth 负责其所需的 `user`、`session`、`account`、`verification` 等认证表。
- 不要让 Drizzle 和 Better Auth 两套迁移同时拥有同一张表。
- 普通查询通过 Drizzle 执行。
- 多条依赖写入需要原子性时使用 D1 `batch()`，不要假设 D1 支持传统交互式事务回调。

典型需要原子批处理的场景：

- 创建删除任务并同时标记 Asset 删除。
- 更新精选相册引用与相册状态。
- 创建 Album 与初始偏好记录（如产品逻辑需要）。

## 9. API 约定

统一前缀：`/api`。

统一 JSON 响应：

成功：

```json
{
  "data": {},
  "meta": {}
}
```

失败：

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Please check the submitted fields.",
    "details": []
  }
}
```

错误码建议：

| HTTP | Code | 说明 |
|---:|---|---|
| 400 | `VALIDATION_ERROR` | 参数不合法 |
| 401 | `UNAUTHENTICATED` | 未登录 |
| 403 | `FORBIDDEN` | 当前账号无权执行操作 |
| 404 | `NOT_FOUND` | 资源不存在或不可访问 |
| 409 | `CONFLICT` | 状态冲突，例如 Draft 已发布 |
| 413 | `FILE_TOO_LARGE` | 文件超过配置上限 |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | 文件类型不支持 |
| 422 | `INVALID_STATE` | 业务状态不允许该操作 |
| 429 | `RATE_LIMITED` | 请求过于频繁 |
| 500 | `INTERNAL_ERROR` | 未预期服务端错误 |
| 503 | `STORAGE_UNAVAILABLE` | 存储暂时不可用 |

所有 API 使用 Zod 校验参数。错误响应不得包含 R2 Secret、完整预签名 URL 或内部堆栈。

## 10. API 契约

### 列表分页

所有列表端点（`GET /api/albums`、`GET /api/albums/:albumId/moments`、`GET /api/moments/:momentId/assets`）统一支持按 sort key 的游标分页：

- 查询参数：`limit`（默认 50 / 60，上限 100）、`cursor`（上一页 `meta.nextCursor`，不透明字符串）。
- 响应：`data` 为本页数组，`meta.nextCursor` 为下一页游标，`null` 表示已到末尾；`GET /api/albums` 首页额外返回 `meta.totals`（全库相册/瞬间/照片计数）。
- `cursor` 无效时返回 `400 VALIDATION_ERROR`，不回退到首页，避免无限列表反复拉取同一页。
- 排序键必须包含唯一列（`id`）作为最后一级，保证同一时间戳的多行不会在页边界重复或丢失。

### 10.1 Auth

Better Auth 默认挂载 `/api/auth/*`。

业务层可提供：

- `GET /api/auth/session`：获取当前 Session / 用户信息（若直接使用 Better Auth Client，也可由客户端 SDK 调用）。

### 10.2 Albums

| Method | Endpoint | 用途 |
|---|---|---|
| `GET` | `/api/albums` | 获取用户 Album 列表和统计 |
| `POST` | `/api/albums` | 创建 Album |
| `GET` | `/api/albums/:albumId` | 获取 Album 详情 |
| `PATCH` | `/api/albums/:albumId` | 修改 Album |
| `DELETE` | `/api/albums/:albumId` | 删除 Album |
| `POST` | `/api/albums/:albumId/feature` | 设置 Featured Album |

创建请求示例：

```json
{
  "title": "Our 2025",
  "description": "A year of little adventures."
}
```

列表响应中的统计字段由服务端计算：`momentCount`、`photoCount`。

### 10.3 Moments

| Method | Endpoint | 用途 |
|---|---|---|
| `GET` | `/api/albums/:albumId/moments` | 获取已发布 Timeline |
| `POST` | `/api/albums/:albumId/moments/drafts` | 创建 Draft Moment |
| `GET` | `/api/albums/:albumId/moments/drafts` | 获取可恢复 Draft |
| `GET` | `/api/moments/:momentId` | 获取 Moment 详情 |
| `PATCH` | `/api/moments/:momentId` | 修改 Moment |
| `POST` | `/api/moments/:momentId/publish` | 发布 Draft Moment |
| `DELETE` | `/api/moments/:momentId` | 删除 Moment |

创建 Draft 请求：

```json
{
  "title": "A day by the sea",
  "eventDate": "2025-10-18",
  "description": "We decided to visit the beach."
}
```

返回 `momentId` 和 `status: "draft"`。Draft 不出现在正常 Timeline 中。

Timeline 查询建议支持 `limit` 和 `cursor`。默认排序与 Database-Schema 一致。

### 10.4 Photos / Assets

| Method | Endpoint | 用途 |
|---|---|---|
| `POST` | `/api/moments/:momentId/assets/upload-intents` | 为多张照片创建上传意图 |
| `PUT` | `/api/assets/:assetId/content` | 经 Worker 中转写入文件字节（`?variant=original\|thumbnail`） |
| `POST` | `/api/assets/:assetId/complete` | 确认单张照片上传完成 |
| `POST` | `/api/assets/:assetId/retry-upload` | 为失败照片重新签发上传地址 |
| `GET` | `/api/moments/:momentId/assets` | 获取 Moment 照片列表 |
| `POST` | `/api/assets/access-urls` | 批量获取缩略图 / 原图临时访问地址 |
| `DELETE` | `/api/assets/:assetId` | 删除照片 |

上传意图请求示例：

```json
{
  "files": [
    {
      "clientId": "local-file-1",
      "filename": "IMG_0001.HEIC",
      "mimeType": "image/heic",
      "size": 8421932,
      "width": 4032,
      "height": 3024,
      "thumbnail": {
        "mimeType": "image/webp",
        "size": 152340
      }
    }
  ]
}
```

响应应逐文件返回：`assetId`、`originalUploadUrl`、`thumbnailUploadUrl`（如有）、需要浏览器发送的 headers、URL expiration。客户端必须使用签发时要求的 HTTP Method 和 Headers。

注意：服务端从可信文件签名/对象检查确认类型与大小；不能仅相信客户端声称的 MIME、尺寸和文件名。

`PUT /api/assets/:assetId/content` 是中转通道，**只作回落**：预签名 PUT 直连 `*.r2.cloudflarestorage.com`，该端点在部分网络（如中国大陆）TLS 握手即失败，此时客户端改用本接口，body 为原始字节、由 Worker 流式写入绑定。约束：

- 需要 `Authorization`，`Content-Length` 必填（缺失 400 `VALIDATION_ERROR`）；原图上限 `MAX_UPLOAD_BYTES`，缩略图 8 MB（超出 413 `FILE_TOO_LARGE`）。
- `variant` 只能是 `original` / `thumbnail`；资产需处于 `pending` / `uploading` / `failed`，`ready` 返回 409 `CONFLICT`（与 `retry-upload` 一致）。
- 存储类型取自对象键扩展名，忽略客户端 `Content-Type`；写入后按实际大小复核。
- 之后仍需调用 `complete`，签名与类型校验不因中转而放宽。

### 10.5 Settings

| Method | Endpoint | 用途 |
|---|---|---|
| `GET` | `/api/settings` | 获取用户偏好 |
| `PATCH` | `/api/settings` | 更新用户偏好 |
| `GET` | `/api/settings/storage` | 获取照片数量与空间统计 |

`PATCH` 请求体字段均可选，至少传一个：

| 字段 | 类型 | 说明 |
|---|---|---|
| `featuredAlbumId` | `string \| null` | 精选相册；`null` 表示回到“最近更新” |
| `photoLayout` | `"grid" \| "timeline"` | 瞬间照片的默认布局，默认 `grid` |

`photoLayout` 只是账号级默认值：瞬间页面的临时切换不写回该字段，避免与默认值互相覆盖。

### 10.6 下载

可以复用 `POST /api/assets/access-urls`，通过 `variant: "original"` 获取下载地址。若需要自定义文件名或 `Content-Disposition`，由签名参数或 Worker 下载代理实现，并保持与安全策略一致。

### 10.7 Trash（回收站）

| Method | Endpoint | 用途 |
|---|---|---|
| `GET` | `/api/trash` | 回收站列表（删除根，游标分页，按 `deletedAt desc, id desc`） |
| `POST` | `/api/trash/:type/:id/restore` | 整根恢复（`type` ∈ `album` / `moment` / `asset`） |
| `DELETE` | `/api/trash/:type/:id` | 单根永久删除（立即物理清理） |
| `POST` | `/api/trash/empty` | 清空回收站（单次限量，返回 `{ purged, remaining }`，客户端循环至 `remaining = 0`） |

列表项字段：`type`、`id`、`title`、`thumbnailUrl`、`momentCount`、`photoCount`、`bytes`、`deletedAt`、`expiresAt`。

规则：

- 回收站以“删除根”为单位：用户删除的相册 / 瞬间 / 单张照片各为一条记录，级联删除的子项不单独列出，随根整体恢复或清理。
- 回收站内容**不占用配额**：删除即释放空间；恢复时重新校验字节 / 照片数 / 相册数 / 瞬间数上限，不足则恢复失败（413 `FILE_TOO_LARGE` / 409 `CONFLICT`，文案以“恢复失败：”开头）。
- 恢复照片 / 瞬间时若父级容器也在回收站，返回 409 提示先恢复父级；父级已被永久清理则无法恢复。
- 恢复不复活根删除之前就已单独删除的子项；封面与精选引用不自动恢复。
- 保留期默认 7 天（`TRASH_RETENTION_DAYS` 可配），到期由 Cron 自动永久清理。
- 管理台删除绕过回收站，直接永久删除（保留审计）。

### 10.8 Account（账号注销，V2.0）

| Method | Endpoint | 用途 |
|---|---|---|
| `POST` | `/api/account/delete` | 提交账号注销（不设冷静期，立即失效） |

请求体：`{ confirmation: "注销账号", password: string }`，响应 `{ data: { requestedAt, status } }`。

- `confirmation` 必须精确匹配，否则 `400 VALIDATION_ERROR`；`password` 必填（不提供验证码注销）。
- 管理员账号 `403 FORBIDDEN`；无密码凭据 `422 INVALID_STATE`（先设置密码）；密码错误 `401 UNAUTHENTICATED`。
- 请求内只落一条 `account_deletions`（`user_id` 主键，重复请求幂等）并删除该用户全部 session 与密码凭据——旧 token 立即 401。
- 内容与 R2 对象由 cron `accountDeletion` stage 分批清理（`pending → cleaning → done`，失败按 1/5/15 分钟退避），账号行最后删除。
- 详见 `docs/prd/V2.0-iOS/Account-Deletion-Plan.md`。

## 11. R2 Object Key 规范

Bucket：

- `daytale-assets-dev`
- `daytale-assets-prod`

V1.0 不按用户或相册创建 Bucket。

Object Key：

```text
albums/{albumId}/moments/{momentId}/originals/{assetId}.{ext}
albums/{albumId}/moments/{momentId}/thumbnails/{assetId}.webp
```

规则：

- Key 由 Worker 生成。
- `albumId`、`momentId`、`assetId` 必须是随机 ID。
- 不在 Key 中放用户邮箱、用户名或其他个人敏感信息。
- 不允许客户端传入原始 Object Key。
- D1 只保存 Key，不保存 R2 二进制。

## 12. 照片上传实现

### 12.1 上传策略

浏览器通过预签名 PUT URL 直接上传 R2，Worker 不转发完整图片文件。

预签名 URL 的签发在 Worker 服务端完成。Cloudflare R2 Workers Binding 本身不生成 S3 Presigned URL，需要在 Worker 中使用 AWS SDK S3 Client 或 `aws4fetch` 等兼容签名实现。

### 12.2 上传步骤

1. 用户选择图片，浏览器读取文件元数据。
2. 前端先提交 Moment 基本信息，创建 Draft Moment。
3. 前端向 Worker 请求批量 upload intents。
4. Worker 验证 Session、Album 所有权、Moment 所属关系、文件数量、大小和允许 MIME。
5. Worker 为每个 Asset 创建 D1 pending 记录和唯一 Object Key。
6. Worker 为原图和缩略图分别生成短期 PUT URL。
7. 浏览器直接 PUT 到 R2。
8. 浏览器逐个调用 complete。
9. Worker 使用 R2 `head()` 或 S3 HEAD 检查对象存在、大小和元数据，成功后更新 Asset 状态。
10. 所有文件处理完后，用户可以发布 Moment；服务端检查至少一张 ready Asset。

### 12.3 失败处理

- 单张失败不影响其他照片。
- 失败 Asset 保留状态和可读错误摘要。
- 重试时重新验证用户与 Asset 归属。
- 重试可以重新签发 URL；若对象已存在，应先 HEAD 检查，避免覆盖有效原图。
- Draft 发布失败时保留 Draft 和已完成 Asset。
- 用户离开页面后，已上传照片和 Draft 保留；本地尚未上传的 File 对象不保证跨会话存在，重新尝试需要再次选择文件。

### 12.4 上传大小与数量限制

限制必须由服务端环境配置，不只在前端硬编码。

建议初始配置：

- 单张照片最大 50 MB（可配置，发布前需实机验证）。
- 单批最多 30 张（可配置）。
- 超出限制时返回 `413 FILE_TOO_LARGE` 或 `400 VALIDATION_ERROR`。
- 初期使用单次 PUT；需要支持更大的图片或不稳定网络断点续传时再增加 Multipart Upload。

### 12.5 浏览器 CORS

由于前端会向 R2 S3 API 域名发起跨域 PUT / GET，需要为 R2 Bucket 配置 CORS：

- `AllowedOrigins`：只包含正式站点和明确的本地开发 Origin。
- `AllowedMethods`：仅开放实际使用的方法，如 `GET`、`PUT`、`HEAD`。
- `AllowedHeaders`：至少包括签名中要求的 `Content-Type` 等请求头。
- 必要时暴露 `ETag` 供前端读取。
- 不使用生产环境 `AllowedOrigins: ["*"]`。

签名时限制 Content-Type；浏览器 PUT 时必须发送与签名一致的 Header。

## 13. 图片缩略图策略

V1.0 需要缩略图，但不引入独立图片服务器。

建议第一阶段由浏览器生成 WebP 缩略图：

1. 原图保持原始格式，直接上传并保存。
2. 浏览器尝试解码图片，按长边限制生成适合 Gallery 的 WebP 缩略图。
3. 原图与缩略图分别上传至 R2。
4. 缩略图失败时，保留原图并将 `thumbnail_status` 标记为 `failed` 或 `unavailable`。
5. Gallery 优先使用缩略图；缺失时降级使用原图或占位图。

HEIC / HEIF 需要单独验证浏览器解码能力。若目标浏览器不能解码，应使用客户端转换适配器生成缩略图，原始 HEIC 文件不做有损覆盖。V1.0 发布前必须在 iOS Safari、Android Chrome、macOS Chrome/Safari 验证 HEIC 选择、上传、预览和原图下载。

如果客户端缩略图方案在目标设备上不稳定，再评估 Cloudflare Images 或专门的图片处理流程；不要在没有验证的情况下把 Worker 当成无成本图片转码服务器。

## 14. 照片访问与私有资源安全

### 14.1 默认私有

- R2 Bucket 保持 Private。
- 不为私人照片开放公共 Bucket / 公共自定义域名。
- Worker 在签发 GET URL 前验证用户、Album、Moment、Asset 的完整归属链。
- 对外只返回短期有效的预签名 URL，不返回 R2 凭据。

### 14.2 URL 生命周期

预签名 URL 是 Bearer Token：拿到 URL 的人可以在有效期内访问对应对象。

因此：

- GET URL 应使用短有效期（建议约 5 分钟，按实际浏览体验调整）。
- PUT URL 也使用短有效期。
- 不在日志或错误报告中记录完整 URL 查询参数。
- 不将预签名 URL 持久化进 D1。
- 过期后重新请求 access URL。
- 移除成员/撤销访问（未来协作版本）不能即时撤销已经签发的 URL；需要依靠较短有效期控制窗口。

### 14.3 访问接口

Gallery 批量获取缩略图地址时使用批量 API，避免 N+1 请求。

服务端必须逐个验证 Asset 是否属于当前用户，并只对 `ready` 状态资源签发地址。

### 14.4 CDN

V1.0 私人照片不需要独立公共 CDN 域名。预签名 URL 使用 R2 S3 API 域名，不能直接替换为自定义域名。

如未来要对私人图像做边缘缓存，另行设计 Worker 图片网关：每个请求先完成权限验证，再按安全的 Cache Key 读取或写入 Cache API。不能因缓存命中跳过鉴权。

## 15. 删除与后台清理

### 15.1 设计原则

D1 与 R2 之间没有跨服务事务。业务删除与 R2 物理清理必须解耦。

### 15.2 删除步骤（用户侧 = 移入回收站）

1. 校验用户拥有目标 Album / Moment / Asset。
2. 使用 D1 `batch()` 将目标及仍存活的子项标记入回收站：写 `deletedAt` 与 `trashRootId`（根为自身 id，级联子项为根 id），**保留原 status**，不写入 `storage_deletion_jobs`。
3. API 返回成功；内容在保留期内可从回收站恢复。
4. 永久清理（用户主动删除 / 清空 / 到期 Cron / 管理台删除）时才将 Object Key 写入 `storage_deletion_jobs`，并置 status `deleting`、清空 `trashRootId`。
5. Scheduled Worker 定期扫描到期任务。
6. 使用 R2 Binding 删除对象。
7. 删除成功或对象不存在时标记任务 `done`。
8. 失败时增加 `attempt_count`、保存错误摘要并设置 `next_attempt_at`。

### 15.3 定时任务

V1.0 使用 Cron Trigger 每隔数分钟执行一次清理任务即可。

一次任务应限制处理条数和执行时间，避免单次运行处理过多对象。清理任务必须幂等。

同时可以清理：

- 超过保留期（`TRASH_RETENTION_DAYS`，默认 7 天）的回收站根。
- 超时未完成的 Draft Moment。
- 长期 `pending` / `failed` 的孤立 Asset（未完成上传不进回收站）。
- 已逻辑删除但仍有未完成 Storage Job 的资源。
- 回收站残片：分批写入中途失败留下的、根已离开回收站但子项仍带 `trashRootId` 的行（根已恢复则子项跟随恢复，根已清理则子项跟随清理）。

清理 Draft 前应设置明确的保留时间，并避免误删用户刚刚创建的内容。建议 Draft 至少保留 7 天后再清理，具体值配置化。

### 15.4 回收站数据语义

- `trashRootId` 为 NULL 表示不在回收站（存活、已永久清理或历史软删数据）；历史软删数据不出现在回收站、不可恢复。
- “在回收站”= `deletedAt IS NOT NULL AND trashRootId IS NOT NULL`；不新增 status 枚举值。
- 恢复与清理的更新语句均带条件（`WHERE trashRootId = ?`），与并发清理竞争时不会误改已清理的行。

## 16. 日期与 EXIF

- `eventDate` 由用户手动选择，是 Timeline 排序依据。
- `taken_at` 是可选照片元数据，仅辅助展示。
- V1.0 可以暂缓完整 EXIF 读取；若读取，仅保存需要的拍摄时间，不默认保存 GPS 坐标。
- 不用上传时间覆盖 Event Date。
- Event Date 使用 `YYYY-MM-DD`，避免 UTC 转换造成日历日期偏移。

## 17. 性能策略

- Album 列表只返回封面缩略图 URL 和统计，不返回照片原图。
- Timeline 只返回 Moment 卡片所需字段及封面缩略图 URL。
- Gallery 分页加载 Asset，缩略图优先。
- Photo Viewer 才请求原图 URL。
- access URL 可批量签发，降低请求数量。
- 页面数据使用 TanStack Query 缓存；上传进度和本地 File 状态放在客户端。
- 不把原始图片 Base64 存到 D1 或普通 JSON API。

## 18. 错误处理与日志

### 18.1 错误处理

- API 统一错误结构。
- 客户端根据错误码显示可操作提示。
- 过期 URL 返回时，客户端重新申请 URL，而不是无限重试同一 URL。
- 上传失败保留单文件状态。
- R2 清理失败进入重试，不影响用户已经看到的逻辑删除结果。

### 18.2 日志

记录：

- Request ID。
- 当前用户 ID（内部日志）。
- API 路由和状态码。
- Asset ID / Album ID（内部日志）。
- 上传完成或失败结果。
- Storage Job 失败原因。

不记录：

- Better Auth Cookie / Session Token。
- R2 Secret。
- 完整 Presigned URL。
- 用户照片内容。

## 19. 安全要求

- 所有业务 API 要求有效 Session。
- 用户 ID 由 Session 提供。
- 每个读写 API 执行所有权检查。
- 对上传文件检查 MIME、大小和实际对象元数据；不能信任文件扩展名。
- R2 Bucket 保持 Private。
- Presigned URL 不长期保存、不公开日志。
- 认证和业务数据访问使用同源 HTTPS。
- 保护修改、删除和上传授权接口免受 CSRF / 跨站请求滥用；按 Better Auth 当前版本的配置要求设置 Cookie 与 Origin 检查。
- 用户输入按纯文本处理，避免 HTML 注入。
- 限制上传意图创建频率和批次大小。

## 20. 环境与部署

建议环境：

| 环境 | Worker | D1 | R2 |
|---|---|---|---|
| Local | Wrangler dev | Local D1 | Local R2 simulation |
| Development | daytale-dev | daytale-dev-db | daytale-assets-dev |
| Production | daytale | daytale-db | daytale-assets-prod |

本地测试使用 Wrangler 本地模拟；需要验证真实 R2 行为时，明确使用开发资源，不允许本地开发配置误指向生产 Bucket。

部署流程：

1. 安装依赖。
2. 运行 TypeScript 检查。
3. 运行 lint / unit tests。
4. 生成并检查 Drizzle 迁移。
5. 在开发 D1 执行迁移。
6. 在开发环境运行集成测试。
7. 构建 React + Worker。
8. 部署到开发环境进行端到端验证。
9. 审核迁移和环境变量后执行生产部署。

## 21. 测试策略

### 21.1 Unit Tests

测试：
- Album / Moment 业务校验。
- Moment 发布条件。
- Asset 所有权校验。
- Featured Album 设置规则。
- Timeline 排序。
- 删除任务重试策略。

### 21.2 Integration Tests

测试：
- Better Auth Session 与 API middleware。
- D1 读写和多语句 batch。
- 预签名上传与完成确认。
- R2 HEAD、GET、DELETE。
- 跨账号访问隔离。
- 删除任务创建与重试。

### 21.3 E2E Tests

完整用户流程：

1. 注册 / 登录。
2. 创建 Album。
3. 创建 Draft Moment。
4. 批量上传多张照片。
5. 模拟其中一张上传失败并重试。
6. 发布 Moment。
7. 查看 Timeline。
8. 进入 Gallery。
9. 打开 Photo Viewer。
10. 下载原图。
11. 删除照片。
12. 删除 Moment / Album。
13. 切换设备或清空浏览器缓存后重新登录，验证云端内容仍存在。

### 21.4 设备验证

重点验证：
- macOS Chrome。
- macOS Safari。
- iOS Safari。
- Android Chrome。

特别验证 iPhone HEIC 照片选择、缩略图生成、上传、预览和原图下载。

## 22. V1.0 技术验收标准

- [ ] React SPA 与 Hono API 可在同一 Worker 项目部署。
- [ ] Better Auth 登录和 Session 正常。
- [ ] 业务表由 Drizzle 管理，认证表迁移职责独立。
- [ ] D1 按用户隔离 Album、Moment 和 Asset。
- [ ] 浏览器可直接向私有 R2 上传原图。
- [ ] 上传 URL 过期后可以重新签发。
- [ ] 上传完成由 Worker 校验 R2 对象。
- [ ] 批量上传支持部分成功。
- [ ] Moment 在至少一张 ready Asset 后才能发布。
- [ ] 私有照片访问前执行所有权检查。
- [ ] 私有照片 Bucket 没有公共读权限。
- [ ] 删除时先创建 D1 清理任务，再删除 R2 对象。
- [ ] R2 删除失败可以重试。
- [ ] 跨设备访问不依赖本地缓存。
- [ ] iOS / Android 浏览器基本照片流程验证通过。

## 23. 实施中需要锁定的配置项

以下配置在编码前由项目负责人确定并写入环境配置：

- 正式域名与开发域名。
- D1 数据库 ID。
- R2 Bucket 名称。
- 上传单文件大小上限。
- 单批上传数量上限。
- Presigned URL 有效期。
- Draft 自动清理保留时间。
- 支持的图片 MIME 类型。
- HEIC 缩略图转换实现。

这些参数应配置化，不散落在前端与 Worker 的多个硬编码位置。

## 24. 官方技术参考

以下链接用于开发时核对当前 API 与版本；实际实现应以项目锁定的依赖版本及官方文档为准。

- [Cloudflare Workers — React + Vite](https://developers.cloudflare.com/workers/framework-guides/web-apps/react/)
- [Cloudflare Workers — Static Assets](https://developers.cloudflare.com/workers/static-assets/)
- [Cloudflare R2 — Presigned URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/)
- [Cloudflare R2 — CORS](https://developers.cloudflare.com/r2/buckets/cors/)
- [Cloudflare R2 — Workers API](https://developers.cloudflare.com/r2/get-started/workers-api/)
- [Cloudflare D1 — Database API](https://developers.cloudflare.com/d1/worker-api/d1-database/)
- [Drizzle ORM — Cloudflare D1](https://orm.drizzle.team/docs/sqlite/connect-cloudflare-d1)
- [Better Auth — Cloudflare](https://better-auth.com/docs/guides/cloudflare)
- [Better Auth — Database](https://better-auth.com/docs/concepts/database)
