# DayTale V2.0 Android — 技术架构文档（Technical-Spec）

> 产品：DayTale
> 文档：Android Technical-Spec
> 版本：V2.0-Android · Rev.2（按 iOS 代码核对修订）
> 运行平台：Android（minSdk 29 / target 35）
> 状态：Architecture baseline（待实施）
> 产品需求：`docs/prd/V2.0-Android/PRD.md`
> 行为事实源：`ios/DayTale/`（iOS 代码）；iOS PRD 仅作参考
> 服务端契约：`docs/prd/V1.0/Technical-Spec.md` §9–§12（唯一事实源）

## 1. 技术目标

- 交付 Kotlin + Jetpack Compose 原生客户端，行为对位 iOS Rev.2 代码实现
  （本地图库优先，云为可选备份）。
- **后端零改动**：Bearer、JPEG 缩略图、注销、验证码登录即注册均已上线。
- Room 为未备份内容唯一真相源；服务端为已备份内容唯一真相源；
  以 `remoteMomentId` 为桥，不做双向冲突合并。
- 创建瞬间零网络、零字节复制；转码与上传只发生在备份时。
- 备份队列可恢复：杀进程、断网、切后台后不丢任务、不产生重复资产。
- **不实现旧版导入队列**（iOS `ImportCoordinator` 仅为消化升级前旧队列；
  Android 全新安装无此包袱）。
- 工程置于本仓库 `android/` 目录（monorepo）。

## 2. 技术选型

版本实施时锁定进 `gradle/libs.versions.toml`；按锁定版本官方文档实现。

| 层 | 选择 | 说明 |
| --- | --- | --- |
| 语言 | Kotlin 2.x + Compose Compiler Gradle 插件 | 协程 + Flow 唯一异步模型 |
| 系统 | minSdk 29 / targetSdk 35 / compileSdk 35 | Scoped Storage 唯一模型 |
| UI | Jetpack Compose（BOM）+ Material 3 | 单 Activity；禁用 Material You 动态取色；强制暗色 |
| 导航 | Navigation Compose 2.9+（type-safe routes） | `@Serializable` 路由；预测式返回 |
| 状态 | ViewModel + StateFlow / Compose State | 服务端实体不二次缓存 |
| DI | Hilt | 可降级手写 AppContainer（未决项 §15） |
| 网络 | OkHttp 5.x + kotlinx.serialization | 手写薄 client，无 Retrofit / 代码生成 |
| 持久化 | Room 2.7+（KSP） | 瞬间、引用（队列状态在引用上） |
| 偏好 | Preferences DataStore | 备份开关、提醒计数 |
| 凭据 | Android Keystore（AES-GCM）+ 私有文件 | 不用已废弃的 security-crypto |
| 图库 | MediaStore + `ContentResolver.loadThumbnail` | 完全 / 部分访问 |
| 降级选择 | AndroidX Activity `PickVisualMedia` | 系统 Photo Picker，零权限 |
| 转码 | `ImageDecoder` + `Bitmap.compress` + AndroidX ExifInterface | HEIC/HEIF/AVIF→JPEG、缩略图 |
| 云端图 | Coil 3.x（内存 + 解码）+ 自建磁盘分级缓存 | 自定义键剥离签名 |
| 后台续传（P1） | WorkManager + dataSync 前台服务 | API 34+ 需 `FOREGROUND_SERVICE_DATA_SYNC` |
| 网络状态 | ConnectivityManager `NetworkCallback` | 非计费门控与恢复泵 |
| 测试 | JUnit + coroutines-test + Turbine；仪器测试 | EXIF golden file 多厂商 |
| 构建 | AGP 8.x + Gradle Kotlin DSL + Version Catalog | JDK 17 |

不引入分析 / 广告 / 崩溃收集 SDK（自用阶段）。

## 3. 工程结构

单模块 `:app` 起步，包结构对位 iOS 目录：

```text
android/
├── settings.gradle.kts
├── build.gradle.kts
├── gradle/libs.versions.toml
├── app/
│   ├── build.gradle.kts
│   └── src/
│       ├── main/
│       │   ├── AndroidManifest.xml
│       │   ├── assets/fonts/Montserrat-Bold.ttf   # 与 iOS 同一文件
│       │   └── java/top/luckysuxin/daytale/
│       │       ├── app/               # Application、MainActivity、RootViewModel（对位 AppModel/RootView）
│       │       ├── core/
│       │       │   ├── networking/    # ApiClient、信封、APIError、AccessUrlStore、NetworkMonitor、UploadPolicy
│       │       │   ├── auth/          # AuthService、TokenStore（Keystore）
│       │       │   ├── images/        # AssetSource、AssetImageProvider、ImagePipeline、PreloadPolicy
│       │       │   ├── library/       # MediaLibrary、MomentStore、DriftAuditor
│       │       │   ├── backup/        # BackupCoordinator、AutoBackupEngine、BackupNudge
│       │       │   ├── media/         # ImageNormalizer、暂存管理（对位 ImportStaging）
│       │       │   ├── db/            # Room 实体、DAO、迁移
│       │       │   └── model/         # DTO（对位 Models.swift）
│       │       ├── design/            # Tokens、Theme、GlassDisc、CoverStack、通用态组件
│       │       └── feature/           # signin / featured / albums / timeline / moment /
│       │                              # viewer / library / trash / settings / backup / deletion
│       ├── test/                      # JVM 单测
│       └── androidTest/               # Room、MediaStore、EXIF golden file
└── Tests/ExifNormalization/           # 固定夹具（对位 ios/Tests）
```

规则：

- `core/` 不 import `feature/` 与 Compose UI；`core/model`、`core/networking`
  纯 Kotlin 可 JVM 测试。
- `feature/` 间不互相 import 内部实现；复用下沉 `design/` 或 `core/`。
- 构建产物、`local.properties`、签名文件不入库；wrapper 与 Version Catalog 入库。

## 4. 分层架构

```text
Compose Screen（渲染 State + 发 Intent，无业务逻辑）
  → ViewModel（UiState、用例编排）
    → Store / Service（MomentStore、BackupCoordinator、AutoBackupEngine、DriftAuditor）
      → 基础层（ApiClient、Room DAO、MediaLibrary、ImagePipeline、TokenStore）
```

1. 双真相源边界：Room 拥有未备份内容；服务端拥有已备份内容；元数据冲突以云端
   为准覆盖本地（同一瞬间不会被两端同时编辑）。
2. 业务规则以服务端为权威；客户端只做体验性预校验。
3. 暂存文件生命周期只归备份模块管；Screen / ViewModel 不碰文件系统。
4. 列表归并是纯函数（§7.4），JVM 可测。
5. 本地写入经 `MomentStore.onPersist` 对位回调通知列表刷新与自动备份泵
   （对位 iOS `libraryRevision` / `revision` 机制）。

## 5. 网络层

### 5.1 ApiClient（对位 `APIClient.swift`）

- OkHttp 单例；`Authorization: Bearer <token>` 由 Interceptor 注入。
- **`Origin: daytale://app`**：所有 `/api/auth/*` 请求必须携带（服务端
  Better Auth `trustedOrigins` 白名单值，原生无浏览器 Origin，缺失会被 CSRF
  校验拒绝）。业务 `/api/*` 请求不需要。
- 信封：`{ data, meta? }` / `{ error: { code, message, details } }`；
  `ignoreUnknownKeys = true`；Better Auth 端点不走信封。
- 错误映射（对位 `APIError`）：完整覆盖 Technical-Spec §9 固定表；
  401 → 「登录已失效，请重新登录。」；404 → 「内容不存在或已被删除。」；
  429 → 「操作太频繁，请稍后再试。」；5xx → 「服务暂时不可用，请稍后重试。」；
  传输失败 → 「网络连接失败，请检查网络后重试。」；解码失败 → 「服务器返回了
  无法解析的数据。」；**PUT 非 2xx → `UPLOAD_FAILED`（客户端伪码，非服务端
  错误码，不重试不重签）**；请求取消单独识别（下拉刷新替换请求不算网络失败，
  对位 `isCancellation`）。
- **无全局 401 拦截器**（iOS 代码现状）：401 作为页面内错误展示；会话有效性
  在启动 bootstrap 校验；退出登录仅用户主动触发。
- 超时：普通请求 30s、资源请求 120s（对位 `timeoutIntervalForRequest/Resource`）；
  `waitForConnectivity = false` 对位（不无限等网）。幂等读请求可重试一次；
  写请求不自动重试（complete 幂等除外）。

### 5.2 分页

- `limit + cursor`；`meta.nextCursor == null` 即末尾；cursor 无效按错误处理，
  不回退首页。
- 页大小对位 iOS：相册 50、瞬间列表 40（`TimelineView`）、资产 60
  （`MomentView`）、回收站默认。
- 排序键 `(eventDate, sortOrder, createdAt, id)` 升序；客户端不重排服务端页内顺序。

### 5.3 环境配置

| 环境 | Base URL | 说明 |
| --- | --- | --- |
| debug | `http://10.0.2.2:5173`（模拟器→宿主 `pnpm dev`） | 真机用 BuildConfig 覆盖为局域网地址（`pnpm dev -- --host`）；cleartext 仅 debug |
| release | `https://daytale.luckysuxin.top` | 与 iOS release 相同 |

图片网关 `https://img.luckysuxin.top/img`（URL 由 API 返回，不自行拼接）。
法律页 `{baseURL}/terms`、`{baseURL}/privacy`（登录页脚注链接）。

### 5.4 使用的服务端端点（全部已存在）

| 域 | 端点 |
| --- | --- |
| 认证 | `POST /api/auth/sign-in/email`、`POST /api/auth/email-otp/send-verification-otp`（type:"sign-in"）、`POST /api/auth/sign-in/email-otp`、`GET /api/auth/get-session`、`POST /api/auth/sign-out`、change-password（Better Auth）；**不调 `/sign-up/email`（已禁用）** |
| 相册 | `GET/POST /api/albums`、`GET/PATCH/DELETE /api/albums/:id`、`POST /api/albums/:id/feature` |
| 瞬间 | `GET /api/albums/:id/moments`、`POST .../moments/drafts`、`GET/PATCH/DELETE /api/moments/:id`、`POST /api/moments/:id/publish` |
| 资产 | `POST /api/moments/:id/assets/upload-intents`、`GET /api/moments/:id/assets`、`POST /api/assets/:id/complete`、`POST /api/assets/access-urls`、`DELETE /api/assets/:id`；**不调 `retry-upload`（仅 iOS 旧队列使用）** |
| 设置 | `GET/PATCH /api/settings`（返回 `{ featuredAlbumId, photoLayout, storage }`，storage 内联）、`GET /api/settings/security`（`{ passwordSet }`） |
| 回收站 | `GET /api/trash`、`POST /api/trash/:type/:id/restore`、`DELETE /api/trash/:type/:id`、`POST /api/trash/empty`（循环至 remaining=0） |
| 注销 | `POST /api/account/delete`（confirmation:"注销账号" + password） |
| 更新 | `GET /app/latest?channel=stable|beta`、`GET /app/download/:versionCode`（**公开，无会话**；`/app/*` 不在 `/api` 下） |

> 侧载更新（`core/update/`）：`UpdateCenter` 一次同时问 stable 与 beta 两条渠道，取 `versionCode` 最大的一个，
> 且 beta 仅在本机 `VERSION_CODE` 高于 stable 时参与比较 —— 手动装过 beta 的机器能继续跟进 beta，stable 用户不会被推测试版；
> 命中 beta 的构建打 `isBeta` 标记（`@Transient`，不走网络），设置行与更新弹窗显示「测试版」。
> beta 请求失败只当该渠道无包，不打断整体检查；stable 失败照常抛给界面。

### 5.5 DTO（对位 `Models.swift`）

`AlbumSummary`（含 `coverImages`、`featured`、统计）、`MomentSummary`
（**无 sortOrder 字段**）、`PhotoAsset`（thumbnailUrl/originalUrl 可空）、
`StorageStats`（photoCount/bytesUsed/bytesLimit/pendingPhotoCount/pendingBytes/
trashItemCount/trashPhotoCount/trashBytes）、`SettingsPayload`
（featuredAlbumId/photoLayout/storage）、`PasswordState`、`TrashItem`
（type/id/title/thumbnailUrl/momentCount/photoCount/bytes/deletedAt/expiresAt）、
`AuthUser`。字段 camelCase 原样解码。

## 6. 认证与会话

### 6.1 TokenStore（对位 `KeychainStore`）

- Keystore 生成不可导出 AES-256-GCM 密钥；token 密文写私有文件。
- 可访问性对位 `kSecAttrAccessibleAfterFirstUnlock`：首次解锁后可读
  （`setUserAuthenticationRequired(false)`）。
- 密钥失效按「无 token」处理，走登录页，不崩溃。
- 日志只输出 token 形状摘要（对位 `TokenShape.describe`），不输出值。

### 6.2 登录（对位 `AuthService` / `SignInView`）

- 验证码模式（默认）：send-verification-otp → sign-in/email-otp；
  未注册邮箱验证通过即注册。密码模式：sign-in/email。
- token 优先取响应体 `token`（原始值），回退 `set-auth-token` 头；
  皆无 → 「登录成功但没有拿到会话凭证，请重试。」
- 登录后 `get-session` 读不到 user → 丢弃 token，报「无法读取账号信息，
  请重新登录。」

### 6.3 会话生命周期（对位 `AppModel`）

```
启动 → Splash → 读 token
  ├─ 无 → SignedOut
  └─ 有 → get-session
       ├─ 有效 → SignedIn：ImagePipeline.setAccount(userId)、AccessUrlStore.reset、
       │         拉 security/passwordSet 与 settings/photoLayout、
       │         恢复备份队列、AutoBackupEngine.pump()
       ├─ 401 → 丢 token → SignedOut
       └─ 网络失败 → SignedOut（保留 token 下次重试）
```

- **强制密码门**（对位 RootView）：`passwordSet == false` → 不可关闭的
  PasswordSheet（新密码 ≥8 位 + 确认）；完成前退出登录 / 注销禁用。
- 退出登录清理：token、ImagePipeline.reset（内存 + 磁盘）、AccessUrlStore.reset、
  OfflineCache.clear、passwordSet 置空；**Room 本地瞬间保留**。
- 注销成功：先清暂存（purgeAll 对位）再走退出清理；Room 本地数据清除。

## 7. 本地数据（Room）

### 7.1 实体（逐字段对位 `LibraryModels.swift`）

```kotlin
@Entity moment_records(
  localId PK, remoteMomentId?, albumId, title, eventDate,
  details?,            // 描述字段名是 details
  sortOrder,           // 默认 0
  createdAt, updatedAt // epoch 毫秒
)
@Entity photo_refs(
  refId PK, momentLocalId FK(CASCADE),
  source,              // MEDIA_STORE | SANDBOX（对位 sourceRaw）
  mediaUri?, localFile?,   // localFile 仅文件名，目录固定 DayTaleLibrary
  remoteAssetId?,
  backupState,         // NONE|QUEUED|UPLOADING|COMPLETING|DONE|FAILED（六态）
  pixelWidth, pixelHeight, capturedAt?, sortIndex
)
```

1. **没有 syncState 列、没有独立 backup_queue 表、没有 outbox 表**
   （iOS 代码现状）。展示状态推导：
   `isBackedUp = remoteMomentId != null`；备份中 = 协调器 activeMomentId；
   待备份 = `backupState != DONE` 计数；失败 = 协调器 lastError。
2. 来源解析优先级：mediaUri > localFile > remoteAssetId（已备份仍优先本地原件）。
3. 索引：`moment_records(albumId, eventDate)`、`photo_refs(momentLocalId)`、
   `photo_refs(backupState)`。
4. schema version = 1 起；Migration 演进，禁 destructive fallback。
5. 向云端瞬间追加照片：创建本地孪生记录（携带 remoteMomentId），新引用
   backupState=NONE 进队列（对位 `append(toLocalTwinOfMoment:)`）。

### 7.2 偏好（DataStore，对位 `BackupPreferences` / `UploadPolicy` / `BackupNudge`）

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `autoBackupEnabled` | true | 首次读取时播种（对位 seeded 逻辑） |
| `wifiOnly` | true | 仅 Wi-Fi（非计费）上传 |
| `nudgeCount` / `lastNudgeAt` / `nudgeSilenced` | 0 / — / false | 提醒限频 |
| `lastBackupSuccessAt` / `lastBackupError` | — | 徽标与面板 |

服务端偏好（featuredAlbumId / photoLayout）登录后拉取，不落本地长期存储；
瞬间页临时布局切换不写回账号默认（对位 `layoutOverride`）。

### 7.3 文件目录（对位 iOS 布局）

| 目录 | 用途 | 生命周期 |
| --- | --- | --- |
| `filesDir/DayTaleLibrary/` | 降级沙盒副本（UUID 文件名保留扩展名） | 引用全删时清理；参与系统自动备份（对位 isExcludedFromBackup=false） |
| `filesDir/staging/` | 备份暂存（`{refId}.{ext}` / `{refId}-thumb.jpg`） | **持久目录**（对位 Application Support，不放 cacheDir 以免系统清理丢任务）；单张 complete 即删；注销 purgeAll |
| `cacheDir/images/{accountId}/` | 云端图磁盘缓存 | 分级 LRU；登出整目录删 |
| `cacheDir/offline/` | 元数据快照 JSON | mtime 即保存时间；登出清空 |

### 7.4 列表归并（纯函数，对位 `TimelineEntry.merge`）

```
本地行 sortKey = (eventDate, record.sortOrder, createdAtMs, localId)
云端行 sortKey = (eventDate, 0, createdAtMs, id)     // 云端 sortOrder 恒取 0
covered = 本地记录中非空 remoteMomentId 集合
双指针升序归并：
  云端行 id ∈ covered → 跳过（本地孪生替代）
  键相等 → 本地行在前
字符串序数比较（对位 SQLite 二进制序）
```

「加载更多」由服务端游标驱动；本地行按位插入不触发网络。

## 8. 图库层（MediaLibrary，对位 `PhotoLibrary`）

### 8.1 权限状态机

```
NOT_DETERMINED → 首次进入用图页面自动弹系统对话框
  API 34+: READ_MEDIA_IMAGES + READ_MEDIA_VISUAL_USER_SELECTED（必须同一次请求，
           否则系统只给「允许 / 不允许」，没有「选择照片」这一档）
  API 33:  READ_MEDIA_IMAGES
  API 29–32: READ_EXTERNAL_STORAGE
  ├─ 全授 → FULL
  ├─ 仅 VISUAL_USER_SELECTED → PARTIAL（「允许全部」重新弹窗）
  └─ 拒绝 → DENIED（Photo Picker 降级 + 应用详情页恢复）
运行期撤销 → 查询失败转 DENIED；Room 记录不动，UI 占位「不可访问」
```

`NOT_DETERMINED` 由 `daytale.permissions/media_asked` 判断，**与 API 级别无关**：
只有「从未弹过」才自动请求，一次拒绝之后不再自动弹，避免每次进页面都糊脸。

权限提示不放在设置页，而是跟着用图的页面走（`MediaAccessNotice`，一行淡色提示 +
文字链接）：新建瞬间、云端瞬间加照片、图库选择器各一处；FULL 时整行隐藏。
文案与动作：

| 状态 | 文案 | 动作 |
| --- | --- | --- |
| NOT_DETERMINED | 浏览相册需要照片权限。 | 允许（弹系统对话框） |
| PARTIAL | 只允许访问部分照片，拍摄时间等信息可能不完整。 | 允许全部（重新弹窗；本页已弹过一次则转应用详情页） |
| DENIED | 未授权访问相册，只能从系统选择器取照片。 | 去开启（应用详情页） |

「照片」行的行为保持不变：FULL/PARTIAL 打开自建网格；DENIED 落 Photo Picker 并把
选中照片复制进 `DayTaleLibrary`。

### 8.2 查询与缩略图

- `MediaStore.Images`，最小投影列，`DATE_TAKEN DESC`（缺失回退 DATE_ADDED），
  选择器初始 limit 3000（对位 fetchLimit）。
- 缩略图 `loadThumbnail`；预览降采样长边 2048；原图 `openInputStream` 读字节。
- 权限缺失时部分 ROM（小米 / HyperOS 等）连 `DATE_TAKEN` 和 EXIF 都不返回，
  拍摄时间退化成 `DATE_ADDED`、备份里的机型与位置也丢失——这是要「全授」而不是
  只依赖 Photo Picker 的原因。
- `ContentObserver` 增量刷新；刷新时丢弃已失效选中项。
- 不申请 ACCESS_MEDIA_LOCATION（备份读原始字节含 EXIF；展示不需解密位置）。

### 8.3 Photo Picker 降级

- `PickMultipleVisualMedia(30)`；结果 URI 立即 IO 复制到 DayTaleLibrary，
  复制完成才写 `photo_refs(source=SANDBOX)`；单张失败不阻塞。
- **双入口常驻**：「从相册选择」（FULL/PARTIAL 走自建网格）+「从文件选择」
  （Photo Picker，任何权限状态都提供，对位 ImportSheet.picker）。

## 9. 备份引擎

### 9.1 组件（对位 iOS Core/Backup）

| 组件 | 职责 |
| --- | --- |
| `BackupCoordinator` | 单瞬间编排：建草稿 → prepare → intents → 串行 PUT → complete → publish |
| `AutoBackupEngine` | 泵：触发点、非计费门控、串行派发、300s 退避、状态流 |
| `ImageNormalizer` | HEIC/HEIF/AVIF→JPEG q0.9 + EXIF 回写 + Orientation 归一；每张缩略图 JPEG q0.8 ≤1600px |
| `BackupNudge` | 提醒限频（仅自动备份关闭时） |
| `DriftAuditor` | 云端 404 对账（每相册 5 分钟节流），报告不自动删 |

### 9.2 单瞬间时序（对位 `BackupCoordinator.backup`）

```
1. activeMomentId = localId；phase = preparing
2. remoteMomentId == null → POST drafts → 存 remoteMomentId
3. pending = refs(backupState != DONE)
   逐张：读字节（MediaStore / 沙盒）→ MIME 分流：
     jpeg/png/webp 原样；heic/heif/avif → JPEG q0.9；其他 → 单张 FAILED
     每张生成缩略图（失败可跳过）→ 写 filesDir/staging/ → backupState = QUEUED
   全部读不出 → 报错终止（不建 intents）
4. POST upload-intents（一批 ≤30；申报 width/height/size/mimeType/thumbnail）
   文件名 photo-{sortIndex+1}.{ext}，ext 跟随上传 MIME
5. phase = uploading(done, total)；串行逐张：
   PUT 原图 → PUT 缩略图 → backupState = COMPLETING → POST complete（幂等）
   → DONE → 删暂存；单张失败 → FAILED（记原因），继续下一张
   每次 PUT 先走签名直传，**失败即回落** `PUT /api/assets/:assetId/content`
   （`?variant=thumbnail` 传缩略图）：R2 S3 端点在部分网络下 TLS 握手即失败，
   而 API 域名可达；回落路径带 Bearer，body 从暂存文件流式上传。
6. phase = publishing → POST publish（部分成功也发布；全失败时 409 → lastError）
7. 成功 → lastSuccessAt；有失败 → lastError 汇总
```

进度映射（对位 `fraction`）：preparing 0.05；uploading 0.05 + 0.9 × done/total；
publishing 0.97。

### 9.3 恢复与幂等

- 启动 / 登录后扫 `backupState ∈ {QUEUED, UPLOADING, COMPLETING, FAILED}`：
  **重新 prepare + 重新申报 intents**（服务端生成新 pending 资产；旧失败资产
  由 cron 清理）。**不走 retry-upload**（该端点仅 iOS 旧队列使用）。
- DONE 跳过；complete 响应丢失可安全重发。
- 暂存文件丢失 → 回读原始字节重做，不报死。

### 9.4 自动备份泵（对位 `AutoBackupEngine`）

- **一个协程排空队列**：`pump()` 用 `while` 连续取下一个可备份的瞬间，不再在 `finally` 里重新 `pump()`；每次尝试之间 `delay(400)`。此前「无进展但返回 0」的瞬间会被立刻重新进入，状态在 `Running` / `Idle` 之间抖动（界面表现为「正在备份」与「还有 N 个瞬间等待备份」闪烁）。
- **「做完了」的判定**：`failed == 0` 且该瞬间已不再出现在 `momentsWithPendingRefs()` 里，才算成功；否则一律进 300s 退避并写 `lastError`。草稿创建失败、发布失败也计入失败（`BackupCoordinator` 不再返回 0）。


```
pump() 触发：启动/登录、MomentStore.onPersist、网络 onAvailable、
            进入精选页、进入备份设置页
条件：autoBackupEnabled && 网络可用 && (wifiOnly → NOT_METERED)
     不满足 → activity = waiting("等网络" | "等 Wi-Fi")
行为：单泵互斥；积压按 createdAt 最旧优先；同瞬间失败 300s 退避；
     手动「立即备份」绕过退避但仍受 Wi-Fi 门控；
     开关关闭停止派发（在传的一张允许完成）
状态：StateFlow<idle | waiting(reason) | running(progress)> + statusText
徽标模式推导：!autoBackupEnabled → off；running → running；
     waiting → waiting；lastError → failure；否则 success
```

### 9.5 P1 后台续传（WorkManager）

- `CoroutineWorker` + `setForeground`，服务类型 dataSync；API 34+ 申报
  `FOREGROUND_SERVICE` + `FOREGROUND_SERVICE_DATA_SYNC` 与
  `<service android:foregroundServiceType="dataSync">`。
- 约束 `NetworkType.UNMETERED`（跟随开关）；`enqueueUniqueWork(REPLACE)`；
  与前台泵共用队列锁，不双跑；worker 可中断可续（dataSync 配额）。

## 10. 图片管线

### 10.1 统一抽象（对位 `AssetSource` / `AssetImageProvider`）

```kotlin
sealed interface AssetSource {
  data class Media(val uri: Uri) : AssetSource
  data class Sandbox(val fileName: String) : AssetSource
  data class Remote(val assetId: String, val url: String?) : AssetSource
  data class Direct(val url: String) : AssetSource   // CDN 占位图等非网关 URL
}
// identity 稳定：Remote 用 assetId，重签不换身份（对位 RemoteImage.task(id:)）
```

尺寸策略（对位代码）：缩略图目标 400px（保持比例）；MediaStore 原图全分辨率；
沙盒原图降采样 2048px；云端原图走管线缓存文件。

### 10.2 云端路径（Coil 3 + 自建磁盘缓存，对位 `ImagePipeline`）

- Coil 负责内存缓存与解码；**关闭 Coil 磁盘缓存**；自定义 Fetcher 先查自建
  磁盘缓存，未命中经 AccessUrlStore 取 URL 下载。
- **缓存键**：`{accountId}_{url.path.replace("/", "_")}`——路径含
  albums/moments/assets id 与 thumbnails/originals 段，天然剥离 exp/sig；
  缩略图层以路径含 `thumbnails` 判定（对位 `_thumbnails_` 子串）。
- 预算与淘汰（对位 `enforceBudgets`，5s 节流）：
  1) 原图 LRU 淘汰至 300MB → 2) 按合计 500MB 继续淘汰原图 →
  3) 缩略图 LRU 淘汰至 200MB → 4) 按合计继续淘汰缩略图。
  LRU 按 mtime，读取即 touch。
- 单张原图 > 25MB 只展示不落盘；**导出/保存/分享读字节不写缓存**。
- 失效：`invalidateAsset/Moment/Album` 按键子串匹配删除；登出 reset 全清。
- 内存缓存成本 = 解码像素字节；同键在途去重。
- 加载顺序：磁盘 → 列表 URL → 失败重签一次（`AccessUrlStore.refresh`）→ 放弃。

### 10.3 AccessUrlStore（对位同名类）

- 内存 `assetId|variant → URL`；`warm(ids, variant)` 批量补签（缺失或
  距 exp < 60s）；`refresh(id, variant)` 单张重签。
- `POST /api/assets/access-urls`，≤200/批分块；在途同键去重；
  **失败静默**（回退列表 URL / 占位，不打断浏览）。
- exp 为 Unix 秒查询参数；TTL 300s；登出 reset。

### 10.4 预加载（对位 `PreloadPolicy` / `preloadNeighbours`）

- 允许：`NOT_METERED && !低电量`。
- 查看器预载 [index-1, index, index+1] 原图，先批量签名再请求。
- 本地网格依赖系统缩略图缓存。

### 10.5 本地路径

- MediaStore：`loadThumbnail` / `ImageDecoder` 降采样；`fullData` 读字节不解码。
- 沙盒：文件降采样；永不写云端缓存、永不发网络。

## 11. UI 架构与设计系统

### 11.1 设计令牌（对位 `Theme.swift`，唯一色值定义处）

```kotlin
object DayTaleColors {
  val Paper  = Color(0xFF000000)
  val Raised = Color(0xFF212121)
  val Ink    = Color(0xFFFFFFFF)
  val Muted  = Color(0xFF757575)
  val Line   = Color(0x1AE6E6E6)
  val Accent = Color(0xFFAD5DF4)
  val Danger = Color(0xFFFF453A)
}
// 圆角：卡片 20dp / 按钮输入框 12dp / 胶片帧 12dp / 瀑布流 4dp / 选择器 2dp
// 标题与正文同为系统无衬线（FontFamily.Default，中文回落系统 CJK 无衬线）；字标 Montserrat-Bold（assets）
// 卡片用 Card 填充 + 0.8dp 亮边（cardSurface），纸黑底上单靠填充读不出边界
// 强制暗色；Material3 darkColorScheme 映射；dynamicColor = false
```

### 11.2 导航图（对位 `RootView`）

```
Splash → SignIn | MainScaffold
MainScaffold：底部栏 3 Tab（精选/相册/设置，accent 着色，saveState/restoreState）
  横屏紧凑：底部栏隐藏 → 右缘 76dp 竖向 Tab 栏（徽标入栏）
Featured → (查看) Moment(云端) | LocalMoment(本地)
Albums → AlbumTimeline → Moment | LocalMoment → PhotoViewer（全屏）
Albums 加号 → AlbumForm；Timeline 菜单 → ImportSheet / AlbumForm / 精选切换 / 删除
Settings → BackupSettings / Cache / Trash / Password / AccountDeletion
强制密码门：passwordSet == false → 不可关闭 PasswordSheet
```

- type-safe 路由；查看器传 momentId/localId + startIndex，资产列表由共享
  ViewModel 提供。
- 时间线与瞬间页隐藏底部栏；预测式返回全链路；查看器下拉关闭优先。

### 11.3 关键组件（参数对位代码）

| 组件 | 要点 |
| --- | --- |
| `FilmReel`（横向胶片，精选与瞬间页共用） | 自定义 SnapFlingBehavior：投影落点最近帧；释放速度 ≥ 阈值（对位 300pt/s）至少沿手指方向前进一帧、不回退；帧尺寸由封面比例（下限 0.4）：横图宽=min(高×比例,宽度预算)、竖图高固定；端留白=(视口−端帧宽)/2；深度 exp(-d/700)，minScale 0.58 / minOpacity 0.42；gap 4dp。精选高 clamp(长边×0.38,330,380) / 横屏 210，焦点帧 ≤70% 宽；瞬间页高 clamp(长边×0.3,180,300)。Android 用 LazyRow + 自定义 snap 实现（iOS 用 UIKit 是因为 SwiftUI snap 语义不足，Compose 可自定义 SnapFlingBehavior 达到同语义） |
| 插入动效 | 按下触感 → 无动画吸附槽位居中 → 80ms 稳定 → 矩形弹簧飞入（open 0.46/0.86）→ 落地接管 → 200ms 后装饰显现（0.3s easeOut）；取消回卷（close 0.34/0.9）；点空白取消；动画缩放 0 全瞬时 |
| `CoverStack` | 前卡 46% / 后卡 36%、±7°、偏移 23% / 下沉 6%、内圆角 3.5%、白 22% 2dp 发丝、无阴影、托盘 raised；空位 CDN 占位图 |
| `GlassDisc` | 抬升面圆盘 + 发丝描边（Android 无 Liquid Glass，统一 fallback） |
| 标题交接 | 页内标题淡出 / 顶栏淡入，阈值 offset/36 |
| 布局捏合 | 宫格→胶片 ≥1.15；胶片→宫格 ≤0.85；仅手势结束判定；顶栏按钮一键切换；切换触感 |
| 云端瞬间宫格 | 2 列瀑布流自然比例，间距 2dp 圆角 3dp |
| 本地瞬间网格 | 3 列方格，间距 8dp 圆角 6dp；不可访问占位 |
| 多选移除（两个瞬间详情页） | 「更多」→ 多选移除 → 顶栏换成「取消 / 移除 N」（空选禁用，危险色；执行中显示「移除中…」）→ 确认「移除这 N 张照片？」；选择态 tile 叠加 `PhotoSelectionMark`（未选 35% 黑蒙层 + 半透明黑底白圈，选中不压暗、白底 `CheckCircleFill` 染 accent），点击改为切换选中而非打开查看器；本地逐条 `removeRef`（仅删引用），云端逐张 `DELETE /api/assets/:id` + `invalidateAsset`，批量后统一失效瞬间详情与封面、校正 photoCount；部分失败汇总「有 N 张没有移除成功」，成功的不回滚 |
| `PhotoViewer`（云端） | Pager + 缩放 + 双击 + 下拉关闭；左上关闭钮、右上 N/M 胶囊；底部四操作（分享/保存/信息/删除，46dp 圆钮黑 45%）；结果胶囊；删除确认；±1 预载。底部留白 = 导航栏 inset + 76dp（无 inset 数据时 108dp），因 Dialog 窗口在部分 ROM 上收不到 inset，取 Activity decorView 的值并在首帧后重读，对齐 iOS 的 safe area + 24 |
| `PhotoViewer`（本地） | Pager + 缩放 + 关闭，无操作栏 |
| 备份徽标 | 五态（running 脉冲 1.0↔1.06/0.8s；waiting 55% 静态；success/failure 单次弹跳 1.22→1/0.45s；off 静态）；单色白 18dp 图标 / 44dp 圆盘 |
| 通用态 | EmptyState（衬线标题+灰说明）/ ErrorState（说明+重试）/ SectionHeader（大写 tracking 1.2）/ FilledButton（accent 12dp 圆角）/ Field（raised+发丝 12dp）/ OfflineBanner |
| 卡片 | 本地卡左上「仅本机」胶囊（黑 45%）；日期 eyebrow 10sp tracking 1.4 / 标题 17sp 两行 / 张数 11sp |

### 11.4 状态管理纪律

- 服务端实体只存 Repository 内存缓存 + 页面 UiState，不写第二份全局 store。
- 跨组件 UI 状态（查看器索引、布局临时切换、多选集合）放 ViewModel /
  rememberSaveable；进程死亡恢复用 SavedStateHandle。
- 本地写入经回调 / Flow 通知列表与泵（对位 onPersist / libraryRevision）。

## 12. 线程与并发

1. IO 全部 `Dispatchers.IO`；UI 收集在 Main；转码解码并行度 1（串行备份）。
2. 备份引擎 Application scope 单实例，Mutex 保证同一时刻至多一个瞬间在传；
   泵与手动共用队列锁。
3. Room Flow 驱动 UI；不在重组里做 IO。
4. Application scope 用 SupervisorJob。
5. 大图纪律：解码一律降采样到目标尺寸；原图字节用完即释放；磁盘缓存存文件，
   内存只存解码位图。

## 13. 安全与日志

1. token 只存 Keystore 加密文件；凭据不进代码 / 日志 / BuildConfig。
2. 日志不输出完整预签名 URL（exp/sig）、照片内容、URI 全量列表；
   token 只输出形状摘要。
3. release 关 OkHttp 日志；debug 过滤 Authorization 与签名查询参数。
4. `allowBackup=true`，排除 token 密文与 cacheDir；DayTaleLibrary 参与备份。
5. release 禁 cleartext；签名密钥走 git-ignored `keystore.properties`
   （提供 example 占位）。
6. R2 直传仅用服务端短期签名 URL；客户端永不持有 R2 凭据。

## 14. 构建、测试与验证

### 14.1 命令

```bash
cd android
./gradlew :app:assembleDebug
./gradlew :app:testDebugUnitTest
./gradlew :app:connectedDebugAndroidTest
./gradlew :app:lint
./gradlew spotlessCheck        # ktlint，实施时接入
```

最低验证：`testDebugUnitTest + lint`；触及 Manifest / 备份链路 / 导航骨架补
仪器测试。如实报告实际执行的命令与结果。

### 14.2 测试分层

| 层 | 内容 | 环境 |
| --- | --- | --- |
| 纯函数 | 归并（云端 sortOrder=0 / covered 替代 / 序数比较）、备份状态推导、错误映射、信封解码、缓存键与淘汰顺序（KB 预算）、提醒限频、胶片吸附函数 | JVM |
| Room | 约束、迁移 | 仪器 |
| MediaStore | 三态权限、Observer 失效占位、Photo Picker 复制 | 仪器（API 29/33/34+） |
| EXIF golden | HEIC 夹具（GPS/Orientation 6/Display P3/DateTimeOriginal/OffsetTimeOriginal）+ AVIF 路径 | 仪器 ≥2 厂商 |
| 集成 | 对 `pnpm dev` 全链路（测试账号隔离；R2 remote 绑定生产桶） | 真机 + 本地 Worker |

### 14.3 提交纪律

沿用仓库约定：每完成一个大功能单独 commit + push（需用户明确要求才执行）；
`type: lowercase imperative summary`；不混无关格式化；不提交
local.properties / 签名 / 构建产物。

## 15. 风险与未决项

| # | 项 | 影响 | 对策 |
| --- | --- | --- | --- |
| 1 | HEIF/AVIF 解码厂商差异 | 个别设备转码失败/色彩偏移 | 单张失败不阻塞；多厂商 golden file |
| 2 | 归并序数比较 | 与服务端 SQLite 二进制序一致性 | 纯函数单测覆盖大小写/中文/同日期边界 |
| 3 | 进程被杀上传即停（P0） | 大批量首备需保持前台 | 对齐 iOS 接受；P1 WorkManager |
| 4 | dataSync 配额（Android 15+） | 后台续传限时 | worker 可中断可续 |
| 5 | Keystore 密钥失效 | 掉登录态 | 按无 token 处理，本地瞬间保留 |
| 6 | Coil 与自建磁盘层集成 | 双缓存/键含签名 | 关 Coil 磁盘缓存；自定义 Fetcher 统一键；单测断言重签命中 |
| 7 | Play 照片权限政策 | 上架被拒 | 核心用途声明 + 降级 + Data Safety |
| 8 | 部分访问行为差异 | 引用残缺 | 占位 + 补授权；仪器覆盖 |
| 9 | Compose snap 语义与 UIKit 差异 | 胶片手感不一致 | 自定义 SnapFlingBehavior 实现「至少一帧不回退」；真机对照 iOS 调参 |

**未决（实施前拍板）：**

1. minSdk 29（默认）。
2. Hilt vs 手写 AppContainer（默认 Hilt）。
3. P1 后台续传是否随首版（默认不随）。
4. 「从瞬间移除」已备份照片是否云端跟删（默认不跟，对齐 iOS 代码；
   见 PRD §12.2）。
5. 全局 401 拦截是否做（默认不做，对齐 iOS 代码）。