# DayTale Rev.2 实施计划（本地图库优先，云为可选备份）

**日期：** 2026-12-07

**基线：** `PRD.md` Rev.2（含同日审计修正）

**范围：** 仅 iOS 客户端 + 文档；后端零改动（审计已确认所需契约全部就绪）

**状态：** Phase A–D 已实施（2026-12-07），Phase E 部分完成

## 实施进度（2026-12-07）

| 阶段 | 状态 | 提交 | 说明 |
| --- | --- | --- | --- |
| 文档 | ✅ | `4654205` | PRD Rev.2 + 审计修正 + 本计划 |
| A 资产抽象层 | ✅ | `df67fb0` | `AssetSource` / `AssetImageProvider`，行为零变化 |
| B 图库与权限 | ✅ | `7b97d39` | PhotoKit 选图、三态授权、引导页、降级入口 |
| C 本地瞬间 | ✅ | `83ee140` | 引用模型、创建零网络、四元组归并、移除语义、缺失占位 |
| D 备份链路 | ✅ | `592b1fa` / `620aee9` | 备份协调器、设置页统计与全量备份、提醒 |
| E 收尾 | ⏳ | — | 文档已更新；真机矩阵、隐私标签复核待做 |
| F 精选混排（追加） | ✅ | `b42806b` | 胶片条合并本地与云端瞬间，标「仅本机」 |
| G 云端对账（追加） | ✅ | `e004cf5` | 逐个核对 404，报告不自动删除 |
| H 自动备份（追加） | ✅ | `33da3fe` | 默认开启、仅 Wi-Fi、失败退避、精选页状态徽标 |

**验证手段：** 每次提交均 `xcodebuild build` + 全量 `xcodebuild test` 通过，
模拟器启动无崩溃。**未做**登录态端到端验证（无测试账号密码），
备份链路的真实网络往返需在真机或有账号的环境走一遍。

**已知缺口（按 PRD 优先级排序）**

| 缺口 | 影响 | 归属 |
| --- | --- | --- |
| 备份无后台续传 | App 被挂起即停，回前台继续 | P1（BGProcessingTask） |
| 旧 `ImportCoordinator` 仍在 | 仅用于升级前队列收尾，新流程不经过 | 一个版本后删除 |
| 备份并发为 1 | 大相册首次备份偏慢 | 观察后再定 |

# 01. 审计结论（计划的事实基础）

对照 PRD Rev.2、worker 代码、iOS 代码逐项核实的结果：

## 1.1 后端契约——全部成立，无需改动

| PRD 假设 | 核实结果 | 证据 |
| --- | --- | --- |
| 首次备份时才建云端草稿 | 成立。`POST /api/albums/:albumId/moments/drafts` 建 draft，列表只查 `status = "active"`，草稿不会泄漏到任何列表 | `worker/services/moment.service.ts` L117、L245 |
| publish 需至少一张 ready | 成立。0 张 ready 时 409，且 publish 可重复调用（幂等，仅重置 status/updatedAt） | 同上 L255–284 |
| 已发布瞬间可追加资产再 publish | 成立。`upload-intents` 对任意 owned moment 开放，publish 幂等 | `worker/routes/moments.ts` L64 |
| 元数据编辑可同步云端 | 成立。`PATCH /api/moments/:momentId`（title/eventDate/description/coverAssetId） | 同上 L28 |
| Bearer 认证 | **代码已实施**（PRD 只记决策，实施状态以本表为准） | `worker/auth/auth.ts` L60 `bearer()` |
| 缩略图 JPEG 契约 | **代码已实施**（同上） | `shared/schemas/asset.ts` L18、`worker/storage/object-keys.ts` L53 |
| 注销账号 | 后端 `POST /api/account/delete` + cron 已上线（迁移 `0007`）；iOS 注销入口与密码强制引导已接入 | `worker/routes/account.ts`、iOS README 进度段 |

## 1.2 审计发现并已修入 PRD 的偏差

1. **合并排序键不是 eventDate 单键。** 服务端游标是 `(eventDate, sortOrder, createdAt, id)` 四元组升序。本地瞬间必须按同键归并，`sortOrder` 恒 0。→ PRD §4.2-5、§13.2-4 已修正。
2. **相册归属未定义。** Rev.2 初稿的 `albumLocalId/albumRemoteId?` 暗示本地相册，但生命周期没定义。决策：**相册保持云端实体**，创建/编辑需网络，列表走已有离线快照；瞬间只能建在已存在相册中。→ PRD §4.2-4、§8.6-3 已修正。
3. **PRD 与实施状态分离**（2026-12-07 用户明确要求）：PRD 只描述目标态需求，不携带「已实施 / 实施状态」标注；代码现状一律记录在本计划 §1.1。PRD 中原有的实施状态行已移除。

## 1.3 iOS 现状与目标的差距（工作量的真实来源）

| 现状 | 目标 | 差距 |
| --- | --- | --- |
| 唯一 SwiftData 模型 `ImportRecord`（上传队列） | `MomentRecord` + `PhotoRef` + 备份队列 | 新增两个模型与轻量迁移 |
| 全部视图直接消费服务端 DTO（`PhotoAsset`/`MomentSummary`），图片一律 URL 驱动 | 统一资产抽象，本地/沙盒/云端三路径 | `RemoteImage`、`CoverStack(urls:)`、`PhotoViewerView(assets:)`、Featured/Timeline/Moment 五个页面都要接抽象层 |
| `ImportCoordinator`：createDraft → stage → 上传 → publish 一条链 | 创建零网络；备份独立触发 | 拆成「本地瞬间服务」+「备份协调器」，传输层复用 |
| `PHPhotoLibrary.requestAuthorization(.addOnly)` 仅保存时用；Info.plist 只有 AddUsageDescription | `.readWrite` 授权 + 读取文案 + 三态降级 | 新增权限模块与 PHPicker 降级路径（现 ImportSheet 可改造复用） |
| 查看器「删除」= 云端删除入回收站 | 「从瞬间移除」（本地引用）与「删除云端备份」两个动作 | 语义拆分，含确认文案 |
| 「保存到相册」对所有照片展示 | PhotoKit 本地照片隐藏该按钮（本来就在相册里） | 条件展示 |
| 无备份提醒、无备份状态角标、设置页无备份区 | §5.7 提醒策略 + 角标 + 设置分区 | 全新 UI |
| 旧流程云端草稿恢复入口 | Rev.2 云端草稿只在备份中出现，不由用户管理 | 移除入口，升级时在途队列按旧逻辑收尾 |

**可完整保留的模块：** `APIClient`、`AccessURLStore`、`ImagePipeline`（继续服务云端图）、`AuthService`/`KeychainStore`、回收站、注销、密码、离线快照、`BackgroundUploader`、`NetworkMonitor`、触感与动效（`InsertMotion`/`StripHaptic`）、既有三个测试文件。

# 02. 实施阶段

原则：**每阶段结束 App 必须可用、可提交**；按用户既定习惯，每完成一个大功能单独 commit + push 一次。阶段顺序保证任何时刻中断都不留半残状态。

## Phase A：资产抽象层（不改任何行为）

纯重构，为后续一切铺路。UI 像素级不变。

1. 定义 `AssetSource` 枚举（`.photoKit(localIdentifier)` / `.sandbox(path)` / `.remote(PhotoAsset)`）与 `AssetImageProvider` 协议：`thumbnail(targetSize:)` / `preview` / `fullData`。
2. `RemoteImage` 改造为接受 `AssetSource`，内部路由：remote 走现有 `ImagePipeline` + `AccessURLStore`（逻辑不动）；photoKit / sandbox 本阶段先留空实现。
3. `CoverStack` 从 `urls: [URL?]` 改为 `sources: [AssetSource?]`；调用方先全部传 `.remote` 包装，行为不变。
4. `PhotoViewerView` 的 `assets: [PhotoAsset]` 改为 `[ViewableAsset]`（含 source + 元数据），调用方包装适配。
5. 既有测试跑绿；新增 provider 路由单测。

**验收：** 全功能回归无差异；`git diff` 无行为语义变化。
**风险：** 低。这是唯一可以完全并行于其他讨论的阶段。

## Phase B：PhotoKit 图库与权限

1. `Info.plist` 增加 `NSPhotoLibraryUsageDescription`（文案按 PRD §3.5）；授权请求改 `.readWrite`（同时覆盖保存，`PhotoActions` 的 `.addOnly` 分支保留为兜底）。
2. 新增 `LibraryService`：授权状态机（四态）、`PHFetchResult` 浏览、`PHCachingImageManager` 缩略图、`PHPhotoLibraryChangeObserver` 增量刷新。
3. `AssetImageProvider` 补齐 photoKit 实现：网格 targetSize 按屏幕 scale；preview 长边 2048；原图 `requestImageDataAndOrientation`；iCloud 回源进度回调（PRD §8.2）。
4. 新增 `PermissionGuideView`（引导页 + 拒绝后设置跳转）与图库多选界面（相册入口进，PRD §7.1-5）。
5. 降级路径：现 `ImportSheet` 改造为「导入副本模式」，选中项落 `Application Support/DayTaleLibrary/`，`isExcludedFromBackup = false`；sandbox provider 实现。
6. 查看器对 photoKit 来源隐藏「保存到相册」；分享改走 provider.fullData。

**验收：** 三种授权状态各建一次选择流程；iCloud 优化存储资产可见下载进度；拒绝权限后 PHPicker 路径完整可用。
**风险：** 中。iCloud 回源的进度/取消交互需要真机调；`.limited` 的补授权入口用系统 picker，不自绘。

## Phase C：本地瞬间与引用模型（核心反转）

1. SwiftData 新增 `MomentRecord`、`PhotoRef`（PRD §4.2）；`ImportRecord` 增加可选 `refId` 字段（轻量迁移，旧记录无 refId 仍按旧逻辑收尾）。
2. 新增 `MomentStore`：本地创建（零网络）、编辑、删除引用；`PHPhotoLibraryChangeObserver` 中标记失效引用（照片被系统删除→占位）。
3. **创建流程反转：** 图库多选 → 写 `MomentRecord(.local)` + `PhotoRef` → 立即刷新 UI。`ImportCoordinator.importPhotos` 的 createDraft/stage/upload 调用从创建路径全部摘除。
4. 列表合并：`MergedTimeline` 组件——本地全集按四元组 `(eventDate, 0, createdAt, localId)` 排序常驻内存，与服务端分页流归并；「加载更多」仍由服务端游标驱动，本地行按位插入。Featured 胶片条与相册时间线共用该组件。
5. 封面：本地瞬间封面取自首个有效 `PhotoRef` 的 provider 缩略图；`CoverStack` 混排本地/云端 source。
6. 删除语义拆分：「从瞬间移除」（删引用，云端已备份资产同时调云端单张删除入回收站）与纯本地移除；确认文案区分。相册删除保持云端级联不变，同时清本地对应 `MomentRecord`。
7. 旧「云端草稿恢复」入口移除；升级时 `resumePending()` 先把在途旧队列跑完（保留一个版本的兼容代码）。
8. 云端侧删除对账：列表刷新时发现远端 moment 消失且本地有 `remoteMomentId` 对应 → 移除本地记录并提示（PRD §4.3-5）。

**验收：** 飞行模式建瞬间/浏览/编辑/移除全通；抓包确认创建零请求；本地+云端混排顺序与服务端一致；系统相册删照片后瞬间出现占位不崩溃。
**风险：** 高（本计划最大工作量）。归并的边界情况：同 eventDate 混排、分页尾部本地行、刷新时远端删除。建议此阶段拆 3 次提交：模型+创建反转 / 列表归并 / 删除语义。
**降级预案（需你拍板）：** 若归并复杂度失控，本地瞬间先入独立「本机草稿区」（时间线顶部固定分区），备份成功后并入主时间线。功能不缩水，只是排序体验降级，后续再补归并。

## Phase D：备份链路

1. `ImportCoordinator` 更名语义为 `BackupCoordinator`：入口改为 `backup(momentLocalId:)`；首次备份建云端草稿拿 `remoteMomentId`，之后增量复用（PRD §5.1 时序）。
2. 传输层全部复用：stage（HEIC 转码 + EXIF + 缩略图，`ImageNormalizer` 不动）、intents、PUT、complete、publish、重签、后台续传、Wi-Fi 门控（文案改「仅 Wi-Fi 备份」）。
3. 备份数据来源改为 provider.fullData（photoKit 需先确保 iCloud 回源完成，进度合并展示；sandbox 直接读文件）。
4. `PhotoRef.backupState` 与队列状态联动；瞬间 `syncState` 聚合推导。
5. UI：瞬间详情「备份」按钮 + 状态角标（空心云/进度环/对勾，≤12pt）；`BackupSheet`（进度、失败重试、暂停）；首次开启说明页（PRD §5.8 三条）。
6. 已备份瞬间新增照片自动入队；元数据编辑有网直写 PATCH、无网入 outbox 排队补发。
7. 提醒组件（PRD §5.7）：三档触发、全局 3 次上限、永久静默开关，计数落 UserDefaults。
8. 设置页：备份总开关、备份状态行（已备份 X/Y · 云端占用 Z）、沙盒副本占用与清理（降级模式）。

**验收：** 30 张满批备份全过；备份中杀进程/断网/切后台恢复；备份失败不影响本地使用；Web 端 publish 后可见且张数一致；关闭备份抓包零照片外传。
**风险：** 中。传输层已被现有代码验证过，新风险集中在「iCloud 回源 + 上传」双进度的合并与中断恢复。

## Phase E：收尾与合规

1. `PrivacyInfo.xcprivacy` 与隐私标签复核（相册读取用途、无收集）；`App-Store-Submission.md` 已更新，真机核对文案一致。
2. 注销账号路径复核：只删云端 + 本地 SwiftData/缓存，文案明确不动系统相册。
3. 测试补齐：归并排序单测（四元组边界）、备份状态机迁移单测、引用失效占位测试；现有 `ImportNormalization` golden file 测试保留。
4. 真机矩阵（PRD §12-3 清单）：三种权限 × iCloud 优化存储 × 弱网 × 杀进程。
5. README 当前进度段重写为 Rev.2 实况。

# 03. 提交与里程碑映射

| 提交序 | 内容 | 对应 PRD 里程碑 |
| --- | --- | --- |
| 1 | 文档：PRD Rev.2 + 审计修正 + 本计划 | — |
| 2 | Phase A 资产抽象层 | M1 前置 |
| 3 | Phase B PhotoKit + 权限 + 降级 | M1 |
| 4 | Phase C-1 模型 + 创建反转 | M2 |
| 5 | Phase C-2 列表归并 + 封面混排 | M2 |
| 6 | Phase C-3 删除语义 + 对账 | M2 |
| 7 | Phase D-1 备份协调器 + 状态机 | M3 |
| 8 | Phase D-2 备份 UI + 提醒 + 设置 | M3 |
| 9 | Phase E 合规 + 测试 + 文档收尾 | M4/M5 |

每次提交独立可运行、单独 push（沿用既定习惯）。

# 04. 待拍板的决策点

| # | 问题 | 建议默认 |
| --- | --- | --- |
| 1 | Phase C 归并若失控，是否接受「本机草稿区」降级预案 | 先按主案做，降级预案仅作逃生门 |
| 2 | 「从瞬间移除」已备份照片时，云端备份是否跟着进回收站 | 跟着删（保持双端一致，回收站 7 天可恢复） |
| 3 | 升级时在途旧上传队列的处理 | 静默按旧逻辑跑完，不打扰用户 |
| 4 | 自动备份（P1）是否随本轮一起实施 | 不随，Rev.2 首版只做手动备份 |

# 05. 明确不做（本轮边界）

- 不改 worker / 数据库 / Web 端任何代码。
- 不做整库自动备份、不做本地相册、不做双向冲突合并。
- 不迁移存量云端照片为本地引用（PRD 既定：存量标为纯云，共存）。
- 不动 Featured 动效、主题令牌、既有测试。
