# DayTale V2.0 iOS 产品需求文档（PRD）

**产品名称：** DayTale
**产品标语：** Every day has a story.
**文档版本：** V2.0-iOS
**产品阶段：** 原生 iOS 客户端（自用 → TestFlight → App Store）
**产品形态：** Native iOS App（SwiftUI）
**文档状态：** 评审基线（2026-12-05 决策锁定，未实施）
**优先级定义：** P0（首版必须实现）/ P1（TestFlight 阶段补齐）/ P2（未来版本）
**基线依赖：** V1.0 `PRD.md`、`Technical-Spec.md`、`Database-Schema.md`、`UI-Spec.md`、《图片缓存系统 PRD》

# 01. 产品概述

## 1.1 定位与背景

V1.0 已交付完整的响应式 Web 产品：相册 / 瞬间 / 照片三级结构、手动创建 Moment、直传 R2 上传链路、签名图片网关与图片缓存系统均已上线。

V2.0 在**不改变产品哲学与后端契约**的前提下，交付原生 iOS 客户端：

1. 手机是照片的产生地，导入体验必须原生（系统选择器、HEIC 处理、持久化上传队列）。
2. 浏览体验对齐原生质感（滚动、手势、缩放、触感反馈）。
3. 后端 API、数据模型、错误码、对象 Key、图片网关全部复用 V1.0，同一账号双端数据完全互通。

## 1.2 产品原则

1. **克制的相册访问：** 只接收用户亲手挑选的照片。不申请相册读取权限，不自动同步，不自动构建瞬间。
2. **人来主导，机器只做引导：** 即使未来引入推荐，也只生成建议，由用户确认；永远不代替用户创建内容。
3. **契约复用优先：** 客户端适配现有服务端契约；后端改动最小化，且逐项列入差异清单（见 §6）。
4. **原生质感：** 交互遵循 iOS 平台习惯，视觉延续 V1.0 UI-Spec 的设计语言，不做第二套设计。

## 1.3 与 V1.0 的关系

| 层 | V2.0 策略 |
| --- | --- |
| 产品概念（Album / Moment / Photo） | 完全沿用 V1.0 §3，本文不重复定义 |
| 业务规则（隔离、统计、删除、回收站） | 完全沿用 V1.0 §11 与回收站规则 |
| 后端 API / 错误码 / 分页 | 复用 Technical-Spec §9–§10，唯一改动为认证载体（见 §6） |
| R2 Object Key / 上传链路 | 复用 Technical-Spec §11–§12（缩略图扩展名契约扩展，见 §6.2） |
| 图片访问（`/img/*` 签名网关） | 复用，缓存规则平移《图片缓存系统 PRD》 |
| 客户端 | 全新 SwiftUI 工程 |
| Android | 未来独立原生工程（Kotlin + Compose），不在本 PRD 范围内 |

# 02. 产品范围

## 2.1 P0 功能清单

| 模块 | 功能 | 对应 V1.0 能力 |
| --- | --- | --- |
| 认证 | 邮箱密码注册 / 登录 / 登出，会话持久化 | Better Auth |
| Featured | 精选相册展示、设置精选、其他相册入口 | PRD §5 |
| Albums | 相册列表 / 创建 / 编辑 / 删除、统计展示 | PRD §6 |
| Timeline | 相册时间线、Moment 封面、游标分页加载 | PRD §7 |
| Moment | 草稿创建 / 恢复 / 编辑 / 发布 / 删除，eventDate 选择与 EXIF 预填 | PRD §8 |
| 照片导入 | PHPicker 系统选择器多选，零相册权限 | 本文 §3 |
| 格式转换 | HEIC / HEIF → JPEG，EXIF 保真 | 本文 §4 |
| 上传 | 持久化上传队列、进度、单张重试、失败摘要 | PRD §9 + 本文 §5 |
| 照片浏览 | 瀑布流 / 网格、全屏查看器（缩放 / 滑动）、下载保存到相册 | PRD §9.4–9.5 |
| 照片管理 | 单张删除（入回收站） | PRD §9.7 |
| 回收站 | 列表 / 恢复 / 单根永久删除 / 清空 | Technical-Spec §10.7 |
| 设置 | 个人资料、存储信息、缓存占用与清理、登出 | PRD §10 |
| 图片缓存 | 分级缓存、签名无关缓存键、账户隔离 | 本文 §8 |

## 2.2 P1 / P2 功能

| 优先级 | 功能 | 说明 |
| --- | --- | --- |
| P1 | 后台上传 | URLSession background，App 退后台 / 被杀后续传（§5.5） |
| P1 | 注销账号 | App Store 上架硬性要求，涉及后端改动需单独批准（§6.4） |
| P1 | 修改密码 | 设置页账号管理 |
| P1 | 元数据离线缓存 | 相册 / 时间线结构本地快照，离线可浏览已缓存内容 |
| P1 | 照片信息面板 | 查看器内展示 EXIF（拍摄时间、设备、位置） |
| P1 | 分享面板 | 系统 Share Sheet 分享照片 |
| P1 | Web 端 HEIC→JPEG 统一转换 | 浏览器端解码 + EXIF 回注，保真对齐 §4.3；worker 零改动（§4.5） |
| P2 | 引导式整理 | 选中照片按 EXIF 日期聚类，建议拆分瞬间，用户确认（§3.5） |
| P2 | 去除位置信息开关 | 导入时可选剥离 GPS（默认保留全部 EXIF） |
| P2 | 照片排序调整 | 与 Web 端同步建设 |
| P2 | 深色模式 | 需先扩展 UI-Spec 设计令牌 |
| P2 | iPad 适配、Widget、Live Photo / 视频 | 未来版本 |

## 2.3 明确不包含

| 功能 | 原因 |
| --- | --- |
| 相册自动同步 / 自动备份 | 产品哲学：克制访问，人来主导 |
| 自动创建 / 自动聚类 Moment | 机器推荐永远不代替人主动编辑；瞬间过多会稀释回顾价值 |
| PhotoKit 相册读取权限 | V2.0 使用免权限 PHPicker，App 内不浏览系统相册 |
| 多人协作 / 社交 / 公开相册 | 沿用 V1.0 排除项 |
| 视频与 Live Photo 动态部分 | 只取静态照片，与 V1.0 一致 |
| 管理台 | 仅 Web 端提供 |
| Android 客户端 | 未来独立工程，双端功能主线各自演进 |

# 03. 相册访问与权限模型

## 03.1 克制原则

DayTale 对系统相册的关系定义为：**「不访问你的相册，只接收你亲手挑选的照片。」**

这句话同时是产品原则和 App Store 隐私叙事，权限设计必须与之完全一致。

## 3.2 导入：PHPicker，零权限（P0）

1. 使用 `PHPickerViewController`（SwiftUI 为 `PhotosPicker`）选择照片。
2. PHPicker 为跨进程系统选择器：App 只获得用户选中的条目，**系统不弹相册权限框，设置中不出现本 App 的相册开关**。
3. 不引入 PhotoKit 读取授权（`PHPhotoLibrary.requestAuthorization` 不出现在 V2.0 代码中）。
4. 加载选中项时使用 `preferredAssetRepresentationMode = .current`，获取原始文件数据（含完整 EXIF），不要求系统转码。
5. Live Photo 只取静态照片表示，不请求 `.livePhotoRepresentation`。
6. iCloud 优化存储的资产由系统选择器自动回源下载；弱网下加载可能较慢，导入界面需展示逐项加载状态，允许用户取消。
7. 单次选择上限与服务端单批上限一致（初始 30 张，以服务端配置为准），超出时提示分批导入。

## 3.3 保存：仅添加权限（P0）

查看器「保存到相册」使用**仅添加**能力（`PHPhotoLibrary` `.addOnly` 授权）：

1. 权限用途字符串（`NSPhotoLibraryAddUsageDescription`）：「用于将你选择的照片保存回系统相册。」
2. 用户拒绝后提供引导文案与跳转系统设置入口，不影响其他功能。
3. 保存必须写入**原始文件数据**（`PHAssetCreationRequest` 以文件 data 添加资源），不得经由 `UIImage` 重编码——后者会丢失 EXIF。
4. 仅添加权限不授予任何读取能力，与 §3.1 叙事一致。

## 3.4 权限清单

| Info.plist Key | 用途 | 阶段 |
| --- | --- | --- |
| `NSPhotoLibraryAddUsageDescription` | 保存照片到系统相册（仅添加） | P0 |
| 相册读取权限 | **不申请** | — |
| 推送 / 相机 / 定位 / 跟踪 | 不申请 | — |

V2.0 不集成任何第三方分析与广告 SDK；App Store 隐私标签按「仅收集账号邮箱与用户主动上传的内容」如实申报。

## 3.5 引导式整理（P2）

在**不引入相册权限**的前提下提供整理引导：

1. 用户通过 PHPicker 选出一批照片后，客户端按 EXIF `DateTimeOriginal`（用户本地时区）做日期聚类。
2. 若聚类结果跨多天，展示建议：「这批照片来自 3 个不同的日子，要拆成 3 个瞬间吗？」
3. 用户可采纳（预填各瞬间的 eventDate 与照片分组）或忽略（保持单瞬间）。
4. 建议只在导入流程内出现，不做后台扫描、不做通知打扰；采纳前不创建任何 Moment。

# 04. 照片导入与格式转换

## 4.1 导入流水线

```text
PHPicker 选择
  → 加载原始数据（.current，含 EXIF）
  → 格式判定与转换（§4.2）
  → 生成 WebP 缩略图（§4.4）
  → 写入本地暂存区（§5.2）
  → 进入上传队列（§5）
```

转换与缩略图在本地完成，全程离线可用；上传是独立阶段，失败不影响已暂存文件。

## 4.2 格式规则（P0）

| 输入格式 | 处理 |
| --- | --- |
| HEIC / HEIF | 转 JPEG 后上传（本节规范） |
| JPEG | 原样直传，不重编码（EXIF 天然保留） |
| PNG / WebP | 原样直传 |
| 其他类型 | 导入时过滤并提示不支持 |

1. 转换使用 ImageIO：`CGImageSource` 读取 → `CGImageDestination` 写出 JPEG。
2. JPEG 质量初始 0.9（可配置，建议区间 0.85–0.9）。
3. **保留原始分辨率**，不做缩放；尺寸与字节上限以服务端配置为准（初始单张 50 MB）。
4. 转换后 MIME 为 `image/jpeg`，上传意图、MIME 校验、Object Key 扩展名全部走现有服务端逻辑，后端零改动。
5. 转换失败（损坏文件、解码失败）标记该张失败并给出可读原因，不阻塞同批其他照片。

## 4.3 EXIF 保真规范（P0）

转换必须保留元数据，规则如下：

1. 通过 `CGImageMetadataCreateMutableCopy` 拷贝源图完整元数据，写出时以 `kCGImageDestinationMetadata` 注入目标图。
2. 必须保留的字典与字段：

| 项 | 要求 |
| --- | --- |
| Exif 字典（含 `DateTimeOriginal`、`OffsetTimeOriginal`、镜头与曝光参数） | 完整保留 |
| TIFF 字典（设备厂商、型号等） | 完整保留 |
| GPS 字典（坐标、海拔、时间戳） | 完整保留（P2 提供用户可选剥离） |
| IPTC 字典（如有） | 完整保留 |
| Orientation | **归一化**：像素转正，目标图 Orientation 置 1，避免查看器二次旋转 |
| 色彩描述文件 | 转换后嵌入目标 ICC profile（保留 Display P3，不静默转 sRGB） |

3. 已知可接受损失：厂商私有 MakerNotes 可能无法被 ImageIO 完整搬运，属平台限制，记录为已知差异，不视为缺陷。
4. `DateTimeOriginal` 用于 Moment `eventDate` 的**预填建议**：取首张有效照片的拍摄日期（用户时区）预填，用户可改；`eventDate` 语义沿用 V1.0 §8.3，与 `createdAt` 严格区分。
5. EXIF 读取失败不阻塞导入，eventDate 回退为空由用户选择。
6. 验收以「转换前后关键 EXIF 字段逐项比对」为准（测试策略见 §12）。

## 4.4 缩略图生成（P0）

**已决策（2026-12-05）：服务端扩展 `.jpg` 缩略图契约，iOS 用 ImageIO 生成 JPEG 缩略图，不引入 libwebp。**

1. 契约扩展（待实施，改动点见 §6.2）：缩略图 MIME 允许 `image/webp` 与 `image/jpeg`；Object Key 扩展名随申报 MIME 生成（`.webp` / `.jpg`）。存量 `.webp` 对象与 Web 端现有行为不受影响，向后兼容。
2. iOS 缩略图为 JPEG：长边 ≤ 1600px，质量初始 0.8（可配置），ImageIO 原生编码，零第三方依赖。
3. 缩略图基于转正后的像素生成，不携带 EXIF（与 Web 端行为一致，隐私上更安全）。
4. 缩略图生成失败：跳过缩略图、原图照常上传，服务端 `thumbnail_status` 走现有降级逻辑（Gallery 回退原图）。
5. 上传意图中如实申报缩略图 MIME / 尺寸 / 字节数，与服务端配额预占逻辑一致。
6. 缓存身份仍为 `accountId + assetId + variant`，不区分缩略图编码格式（《图片缓存系统 PRD》中「缩略图为 WebP」的表述自 V2.0 起扩展为 WebP / JPEG 双格式）。

## 4.5 双端格式策略

1. iOS 端 HEIC / HEIF 统一转 JPEG（§4.2）。
2. **Web 端同步建设 HEIC→JPEG 转换（P1，已决策）**：
   - Chrome / Firefox 无法原生解码 HEIC，需引入 libheif WASM 解码（候选 heic2any）；Safari 可原生解码。选型与内存实测在实施时完成。
   - canvas 重编码会丢失 EXIF：必须先从 HEIC 解析元数据（候选 exifr，需覆盖 GPS），再回注 JPEG，保真口径对齐 §4.3（Orientation 归一、色彩不偏移）。
   - **该转换不需要改动 worker**：`image/jpeg` 本就在允许 MIME 列表内，改动全部在 Web 客户端。
3. 收益：查看器直接展示原图，统一 JPEG 后新上传照片在所有浏览器可显示（现状 HEIC 原图在 Chrome / Firefox 无法渲染）。
4. **不迁移、不重转**存量 HEIC 原图；两种来源格式并存，网关均支持。
5. JPEG 原图通常比 HEIC 大 30–50%，属已接受的存储与流量代价；配额统计口径不变（按实际字节）。

# 05. 上传链路

## 5.1 契约复用（P0）

完整复用 V1.0 上传契约，客户端不发明新端点：

| 步骤 | 端点 |
| --- | --- |
| 创建 / 恢复草稿 | `POST /api/albums/:albumId/moments/drafts`、`GET .../drafts` |
| 批量上传意图 | `POST /api/moments/:momentId/assets/upload-intents` |
| 直传 R2 | 预签名 PUT（原图 + 缩略图），Method 与 Headers 严格按签发值发送 |
| 确认完成 | `POST /api/assets/:assetId/complete` |
| 失败重签 | `POST /api/assets/:assetId/retry-upload` |
| 发布 | `POST /api/moments/:momentId/publish`（服务端校验至少一张 ready） |

原生请求无浏览器 CORS 约束，R2 Bucket CORS 配置无需改动；签名绑定的 Header（如 Content-Type）仍必须逐一匹配。

## 5.2 本地上传队列（P0）

区别于 Web 端「File 对象不跨会话」，iOS 必须做到**杀进程不丢任务**：

1. 转换产物（JPEG + WebP）写入 `Application Support` 下的暂存区（不放 Caches，避免系统回收）。
2. 队列元数据本地持久化（SwiftData）：`clientId`、`assetId`（意图返回后）、目标 momentId、文件路径、字节数、状态、失败摘要、时间戳。
3. 状态机：`staged → uploading → completing → done`；任一环节失败进入 `failed`（保留失败原因，可单张重试）。
4. App 重启后从暂存区与队列记录恢复未完成任务；**不信任重启前签发的 URL**，一律经 `retry-upload` 重签后继续（服务端 HEAD 检查防止覆盖已传对象）。
5. `complete` 按幂等处理：网络中断导致响应丢失时可安全重发。
6. 单张成功后清理对应暂存文件；`done` 记录保留至瞬间发布完成后归档清理。
7. 上传界面展示：逐张缩略图、状态、进度、失败原因、单张重试按钮（对齐 V1.0 §9.2）。
8. 草稿与已完成资产服务端持久保留：用户中途离开，回来后可恢复草稿继续（对齐 V1.0 §12.3）。

## 5.3 失败与配额（P0）

1. 单张失败不影响同批其他照片。
2. 预签名 URL 过期：PUT 返回失败时走 `retry-upload` 重签，不重新创建资产。
3. 配额类错误（`413 FILE_TOO_LARGE` / `409 CONFLICT`）展示服务端可读文案，引导用户清理空间；客户端不做静默重试。
4. 客户端默认限制与服务端配置对齐（单张 50 MB、单批 30 张），**以服务端为权威**；超限在导入阶段提前拦截并提示。
5. `401` 统一触发会话失效流程（§6.1），队列冻结保留，重新登录后继续。

## 5.4 网络策略（P0）

1. MVP 为前台上传：URLSession 常规配置，并发上限初始 2–3 张。
2. 默认允许蜂窝网络上传，设置页提供「仅 Wi-Fi 上传」开关（P1）。
3. 网络切换 / 中断：任务回到可重试状态，不丢暂存文件。

## 5.5 后台上传（P1）

1. 采用 URLSession background configuration + `uploadTask(with:fromFile:)`（background 会话只支持文件源）。
2. 设计约束：系统调度不保证及时；恢复时预签名可能已过期，需「重新签名再续传」；`complete` 确认在 App 回前台补发。
3. 后台会话事件在 App 重新启动时送达，队列恢复逻辑（§5.2）必须兼容该路径。
4. 该项独立实施与验收，不阻塞 P0 交付。

# 06. 认证与后端契约差异

## 6.1 Bearer 会话（P0）

V1.0 为 Session Cookie；iOS 采用 `Authorization: Bearer <session token>`：

1. 后端启用 Better Auth 官方 bearer 插件，登录响应透出 session token（具体载体按项目锁定版本的官方文档实现，不照抄 Beta 示例）。
2. `requireUser` 中间件链路兼容 Bearer 载体；`userId` 仍只来自验证后的会话，错误码与 404 归属策略不变。
3. 客户端将 token 存入 **Keychain**（不落 UserDefaults / 明文文件）；登出时清除 token 与本地缓存（§8.5）。
4. 任何 API 返回 `401 UNAUTHENTICATED`：清除本地会话、回到登录页、保留上传队列与暂存文件，重新登录后恢复。
5. Web 端 Cookie 会话不受影响，双端可同时在线。

## 6.2 后端改动清单

| 项 | V1.0 现状 | V2.0 要求 | 改动位置 | 阶段 |
| --- | --- | --- | --- | --- |
| 认证载体 | Session Cookie | 增加 Bearer 支持 | Better Auth 配置 + 会话中间件 | P0，**已批准（2026-12-05），待实施** |
| 上传 MIME | 允许 HEIC 原样 | iOS 传 JPEG，走现有校验 | 无后端改动 | — |
| 缩略图契约 | 仅 `image/webp` / `.webp` Key | 扩展允许 `image/jpeg` / `.jpg`，扩展名随申报 MIME | `shared/schemas/asset.ts`（literal → enum）、`worker/storage/object-keys.ts`（thumbnailKey 扩展名）、`worker/services/photo.service.ts`（complete 字节校验按申报 MIME） | P0，**已决策（2026-12-05），待实施** |
| R2 CORS | 浏览器跨域约束 | 原生无 CORS | 无后端改动 | — |
| Web HEIC→JPEG | 原样直传 | 浏览器端转换 + EXIF 回注 | 仅 Web 客户端，无后端改动 | P1 |
| 注销账号 | 无 | App 内注销（级联清理数据） | Better Auth deleteUser + 业务清理 | P1，需单独批准 |

缩略图契约扩展**无数据库迁移**（`thumbnail_key` 为文本列），图片网关已支持 jpg，无需改动；存量 `.webp` 向后兼容。除上表外，V2.0 **不新增端点、不新增错误码、不改数据库 Schema**。

## 6.3 Swift API 层（P0）

1. 手写 Codable DTO + 薄 API client，对齐 `{ data, meta? }` / `{ error: { code, message, details } }` 信封；不引入 OpenAPI 代码生成。
2. DTO 与 `shared/schemas` 的 Zod 契约以 Technical-Spec §10 为唯一事实源；字段命名沿用 camelCase 原样解码。
3. 错误码枚举完整覆盖 Technical-Spec §9 固定表，未知 code 归入通用错误展示，不崩溃。
4. 游标分页遵循 §10 列表约定：`cursor` 无效按错误处理，不回退首页。
5. API 层独立为可测试模块（纯 Swift，不依赖 UI），解码与错误映射有单元测试。

## 6.4 注销账号（P1）

1. App Store 规则：提供注册就必须提供 App 内注销。上架前为硬性门槛。
2. 交互：设置页入口 → 明确告知删除范围（相册 / 瞬间 / 照片 / 账号）→ 二次确认 → 执行。
3. 后端级联清理复用软删除 + 后台清理机制，具体方案另行技术评审（涉及 auth 与数据删除，需单独批准）。
4. 自用 / TestFlight 阶段可延后，但接口与入口位置在 P0 预留。

# 07. 信息架构与页面

## 7.1 导航结构（P0）

沿用 V1.0 三模块信息架构，映射为原生容器：

1. 根视图 `TabView`：**Featured / Albums / Settings**。
2. 每个 Tab 内 `NavigationStack`；相册 → 时间线 → 瞬间 → 查看器逐级 push。
3. 查看器以全屏 cover 呈现，支持下拉手势关闭。
4. 登录态之外只呈现登录 / 注册页。

## 7.2 页面清单

| iOS 页面 | 对应 Web 路由 | 说明 |
| --- | --- | --- |
| SignIn / SignUp | `/sign-in` 等 | 邮箱密码 |
| FeaturedTab | `/` | 精选相册 + 其他相册 |
| AlbumsTab | `/albums` | 列表、创建、编辑、删除 |
| AlbumTimeline | `/albums/:id` | 时间线、游标分页、草稿恢复入口 |
| MomentDetail | `/albums/:id/moments/:id` | 网格 / 瀑布流、布局切换（账号默认值走 settings） |
| NewMoment / EditMoment | 创建 / 编辑流程 | 标题、eventDate、描述、导入与上传队列 |
| PhotoViewer | 全屏查看器 | 缩放、左右滑动、保存、删除、信息面板（P1） |
| Trash | `/trash` | 删除根列表、恢复、永久删除、清空 |
| SettingsTab | `/settings` | 资料、存储、缓存管理、登出、注销（P1） |

页面行为、空状态、错误状态、确认弹窗文案基线沿用 V1.0 PRD 对应章节与 `components/ui` 语义（empty-state / error-state / skeleton 的原生等价物），不重新设计产品逻辑。

## 7.3 关键原生交互（P0）

1. 时间线与照片网格：滚动流畅优先，缩略图渐进加载，视口附近预加载（§8.4）。
2. 查看器：双指缩放、双击放大、左右滑动切换、下拉关闭；相邻原图预加载。
3. 删除操作：确认弹窗 + 触感反馈；破坏性操作用系统红色语义。
4. 上传进度：逐张状态实时刷新；发布按钮在至少一张 ready 后可用。
5. 保存到相册：成功 / 失败均给出明确反馈（Toast / HUD）。

## 7.4 视觉规范（P0）

1. 延续 UI-Spec 的设计语言：纸感底色与墨色文字对应 SwiftUI 颜色资产（`paper` / `ink` / `muted` / `line` / `accent` 同名令牌，色值以 `src/styles/index.css` `@theme` 为准，禁止散落硬编码色值）。
2. 标题衬线 / 正文无衬线的字体气质映射为系统字体设计变体（`.serif` / `.default`），不内置第三方字体文件。
3. 圆角、留白、封面比例等既有组件规范不重新设计；原生控件（TabBar、NavigationBar、Sheet）遵循系统默认。
4. 深色模式 P2，需先在 UI-Spec 层面扩展令牌。

# 08. 图片加载与缓存

## 8.1 访问契约（P0）

1. 批量获取地址：`POST /api/assets/access-urls`（thumbnail / original），禁止逐张 N+1 请求。
2. 图片经自有域名 `/img/*` 签名网关流式返回；签名短有效期，过期重新批量签发。
3. 客户端不持久化签名 URL 作为资源身份；日志不记录完整签名查询参数。

## 8.2 缓存身份（P0）

平移《图片缓存系统 PRD》§5.4：

```text
accountId + assetId + variant   （variant ∈ thumbnail / original）
```

1. 缓存键**剥离签名参数**（`exp` / `sig`）：同一资产同一规格无论重签多少次都命中同一条缓存。
2. `version` 字段恒为 1，与 Web 端一致，为未来可变资产预留。
3. 不同账户缓存严格隔离。

## 8.3 分级与容量（P0）

沿用三级策略与初始预算（可配置）：

| 级别 | 触发 | 预算 | 清理优先级 |
| --- | --- | --- | --- |
| Thumbnail | 列表自动缓存 + 预加载 | 200 MB | 低（尽量保留） |
| Original · 查看 | 打开大图后缓存 + 相邻预加载 | 300 MB | 高（先清理） |
| Original · 保存 | 用户主动保存到相册 | 不写缓存 | — |

1. 软性总上限 500 MB，LRU 清理；单张原图超过 25 MB 跳过缓存、仅正常展示。
2. 磁盘缓存写入 App Caches 目录（系统可回收，符合缓存语义）；自行维护占用记录，不只依赖系统容量。
3. 缓存不可用时整体降级为无缓存模式，不影响功能正确性。

## 8.4 预加载（P0）

1. 时间线 / 网格：视口附近少量缩略图预加载。
2. 查看器：前后相邻 1–2 张原图预加载。
3. 蜂窝网络下收敛预加载激进度；低电量模式暂停预加载。

## 8.5 隔离与清理（P0）

1. 登出 / 会话失效 / 切换账号：清除当前账户全部图片缓存。
2. 照片 / 瞬间 / 相册删除成功：失效对应缓存条目。
3. 设置页提供：缓存占用展示（分规格）、一键清理、清理结果反馈。
4. 清理缓存不触碰云端照片与元数据。

## 8.6 离线浏览（P0 基线 / P1 增强）

1. P0：已缓存图片在离线时可正常展示（查看器命中缓存即可打开）；无缓存时展示占位与重试。
2. P1：相册 / 时间线元数据本地快照，离线可浏览完整结构。
3. 所有写操作（创建 / 上传 / 删除）需网络；离线时明确禁用并提示，上传队列除外（自动等待网络）。

# 09. 技术架构

## 9.1 技术选型

| 层 | 选择 | 说明 |
| --- | --- | --- |
| 最低系统 | iOS 18.0（已确认） | `@Observable`、SwiftData、SwiftUI 成熟度 |
| UI | SwiftUI + NavigationStack / TabView | 原生质感基线 |
| 状态 | `@Observable` store | 服务端数据单一事实源，禁止双份缓存状态 |
| 网络 | URLSession（async/await） | P1 增加 background 会话 |
| 照片选择 | PhotosUI（PHPicker） | 零权限 |
| 格式转换 | ImageIO | HEIC→JPEG 与 JPEG 缩略图，零第三方编码依赖 |
| 本地持久化 | SwiftData（队列 / 元数据快照） | 暂存文件在 Application Support |
| 凭据 | Keychain | session token |
| 图片加载缓存 | Nuke（SPM，自定义 cache key）或等价方案 | 双 DataCache 实例分别承载 thumbnail / original 预算 |
| 测试 | XCTest / Swift Testing | 转换保真、DTO、队列状态机 |

第三方依赖仅限上表所列用途；不引入分析 / 广告 / 崩溃收集 SDK（自用阶段）。

## 9.2 分层原则

1. `Views`（SwiftUI）→ `Stores`（@Observable）→ `Services`（导入 / 转换 / 上传队列 / 缓存）→ `APIClient`。
2. 业务规则以服务端为权威；客户端只做体验性预校验（尺寸 / 数量 / 格式），不复制归属校验逻辑。
3. APIClient 与 DTO 为纯 Swift 模块，不 import SwiftUI，可独立测试。
4. 上传队列是唯一持有暂存文件生命周期的模块；View 不直接操作文件系统。

## 9.3 工程位置

iOS 工程置于本仓库 `ios/` 目录（monorepo），与 `docs/`、`shared/schemas` 同仓，便于契约对照与文档同步；Xcode 工程与 SPM 依赖锁定文件入库，`xcuserdata`、构建产物忽略。

## 9.4 安全与日志

1. token 只存 Keychain；任何凭据不进代码、不进日志。
2. 日志不输出完整预签名 URL（含查询参数）、不输出用户照片内容。
3. 本地暂存与缓存目录使用系统默认文件保护等级；登出清理见 §8.5。
4. 与后端一致：错误展示使用服务端可读 message，不暴露内部细节。

# 10. 非功能需求

1. **性能：** 千张级照片网格滚动不掉帧（缩略图 + 复用 + 预加载）；查看器打开到可交互体感即时（缓存命中）。
2. **稳定：** 上传队列在杀进程、断网、切后台、来电中断后可恢复；不丢已暂存文件。
3. **兼容：** iPhone 优先，iOS 18+；iPad 以兼容模式运行不崩溃（专属适配 P2）。
4. **隐私：** 权限面最小化（§3.4）；无第三方数据收集。
5. **流量：** 列表只用缩略图；原图仅在查看 / 保存时按需拉取；蜂窝预加载收敛。

# 11. 里程碑与验收

## 11.1 里程碑

| 阶段 | 交付 | 验收口径 |
| --- | --- | --- |
| M1 只读浏览 | Bearer 认证（已批准，待实施）、缩略图契约扩展、Featured / Albums / Timeline / 查看器、图片缓存 | 同一账号与 Web 端数据一致；缓存重签命中 |
| M2 导入上传 | PHPicker、HEIC 转换 + EXIF 保真、缩略图、持久化队列、草稿 / 发布 | §4.6 / §5.6 验收全过；杀进程恢复实测 |
| M3 完整管理 | 编辑 / 删除 / 回收站 / 设置 / 缓存管理 | 与 Web 端行为逐项对齐（含配额与恢复规则） |
| M4 TestFlight | 打磨、真机矩阵、隐私清单、开发者账号 | 自用稳定运行两周无数据问题 |
| 上架前 | 注销账号（P1）、隐私标签、审核材料 | App Store 合规清单（§11.2） |

## 11.2 App Store 合规清单（上架前逐项核对）

1. App 内注销账号（§6.4）。
2. 隐私 nutrition label 如实申报；隐私清单（Privacy Manifest）与所用 SDK 的 required-reason API 声明。
3. 权限用途文案与实际行为一致（仅「保存到相册」一项）。
4. 纯邮箱密码登录，不触发 Sign in with Apple 强制要求；未来若加第三方登录需重新评估。
5. TestFlight / 上架需付费开发者账号（99 USD/年）。

## 11.3 P0 总验收标准

1. 双端互通：iOS 创建的相册 / 瞬间 / 照片在 Web 端完整可见可用，反之亦然。
2. 权限叙事成立：全程导入照片不出现相册读取权限弹窗；系统设置中本 App 无相册读取开关。
3. EXIF 保真：HEIC 转 JPEG 后 §4.3 必保字段逐项一致，Orientation 归一，色彩无肉眼可见偏移。
4. 队列可靠：上传中杀进程 / 断网，重启后任务全部可恢复并完成，无重复资产、无孤儿暂存文件。
5. 缓存正确：同一资产重签后命中缓存；登出后缓存清空；删除后缓存失效。
6. 错误对齐：所有失败路径展示固定错误码表内的可读文案，无崩溃、无静默失败。

# 12. 测试策略

1. **单元测试：**
   - 转换保真：固定 HEIC 测试夹具（含 GPS、Orientation ≠ 1、Display P3、DateTimeOriginal），转换后逐字段断言；作为 golden file 测试入库。
   - DTO：成功 / 失败信封、全部错误码、分页游标边界解码。
   - 队列状态机：各状态迁移、失败重试、重启恢复、complete 幂等。
2. **集成测试：** 对本地 Worker（`pnpm dev`）跑真实上传链路；注意 R2 remote 绑定，测试账号与测试相册隔离，不触碰真实数据。
3. **真机验证清单（发布前必过）：**
   - HEIC / JPEG / PNG / 截图 / iCloud 优化存储资产导入。
   - 30 张满批上传；弱网（Network Link Conditioner）下过期重签。
   - 上传中杀进程、切后台、断网恢复。
   - 保存到相册后在系统照片 App 中核对 EXIF。
   - 千张网格滚动性能；缓存清理与登出隔离。

# 13. 决策记录与剩余风险

## 13.1 已锁定决策（2026-12-05 评审）

| # | 决策项 | 结论 |
| --- | --- | --- |
| 1 | 缩略图编码契约 | 服务端扩展 `.jpg` 缩略图契约（改动点见 §6.2）；iOS 用 ImageIO 生成 JPEG 缩略图，不引入 libwebp |
| 2 | Web 端格式统一 | Web 同步建设 HEIC→JPEG 转换（P1）；worker 零改动，浏览器端解码 + EXIF 回注（§4.5） |
| 3 | 最低系统版本 | iOS 18.0 |
| 4 | Bearer 认证后端改动 | 已批准，待实施（M1） |

以上决策仅落库为方案基线，**未实施任何代码改动**。

## 13.2 剩余风险与开放问题

| # | 项 | 说明 | 默认倾向 |
| --- | --- | --- | --- |
| 1 | MakerNotes 丢失 | ImageIO 搬运元数据的平台限制 | 接受，记录为已知差异 |
| 2 | JPEG 体积膨胀 | 比 HEIC 大 30–50%，占用配额与流量 | 接受（已确认） |
| 3 | 弱网大文件 PUT 过期 | 50 MB 级文件在慢网络可能超出签名有效期 | retry-upload 重签兜底；实测后可调有效期 |
| 4 | Web HEIC 解码依赖选型 | libheif WASM 体积约 1 MB+，大图转换内存峰值需实测；EXIF 回注需覆盖 GPS，IPTC 保真可能低于 iOS | P1 实施时选型实测，接受与 iOS 的微小保真差异 |
| 5 | SwiftData 迁移 | 队列 Schema 后续演进需要迁移策略 | 首版锁定最小字段集 |
| 6 | 开发者账号 | TestFlight 前需购买 | M4 前完成 |

# 14. 未来版本方向

1. **Android 原生客户端：** Kotlin + Jetpack Compose；系统 Photo Picker（Android 13+）与 PHPicker 同样免权限，隐私叙事双端一致。双端独立演进，仅共享后端契约。
2. **引导能力增强：** 在用户授权前提下评估 PhotoKit 只读接入（如「上周拍了 40 张照片」提示），但永远只做建议，不自动创建。
3. **后台上传与仅 Wi-Fi 策略**（P1 落地后评估默认开启）。
4. Widget / 回忆回顾 / Live Photo 与视频：待产品主线稳定后另行立项。