# DayTale V2.0 Android 产品需求文档（PRD）

**产品名称：** DayTale

**产品标语：** Every day has a story.

**文档版本：** V2.0-Android・Rev.2（按 iOS 代码核对修订）

**产品阶段：** 原生 Android 客户端（自用 → 内测 → Google Play）

**产品形态：** Native Android App（Kotlin + Jetpack Compose）

**文档状态：** 评审基线（待实施）

**优先级定义：** P0（首版必须实现）/ P1（内测阶段补齐）/ P2（未来版本）

**事实源声明：** 本文以 **iOS 代码实现**（`ios/DayTale/`）为唯一行为事实源，

iOS PRD（`docs/prd/V2.0-iOS/PRD.md`）仅作参考。iOS PRD 与代码不一致之处，一律

以代码为准，并在 §12.3 列出差异清单。服务端契约以 V1.0 `Technical-Spec.md`

§9–§12 为准（Bearer、JPEG 缩略图、注销账号均已随 iOS 上线，**后端零改动**）。

**基线依赖：**



* V1.0 `Technical-Spec.md`、`Database-Schema.md`、`UI-Spec.md`

* `docs/prd/Sign/PRD.md` V1.1（邮箱验证码登录即注册）

* `docs/prd/V2.0-iOS/Account-Deletion-Plan.md`（注销流程）

* iOS 源码：`ios/DayTale/`（行为事实源）

# 01. 产品概述

## 1.1 定位与背景

V1.0 已交付响应式 Web；V2.0-iOS Rev.2 已交付「本地图库优先，云为可选备份」的

原生 iOS 客户端。Android 端延续同一产品判断：



1. **本地优先：** 打开 App 就是看自己手机里的照片。瞬间和相册是组织层，不是存储层。

   默认情况下照片不复制、不转码、不上传。

2. **云是可选备份：** 照片字节只在备份时进入 R2—— 默认由自动备份（仅 Wi-Fi）执行，

   也可以单个瞬间手动触发，或整体关闭。没备份的照片只存在于这台手机。

3. **Web 是备份的查看端：** Web 端看到的一直是「已备份」的内容，这是设计，不是缺陷。

一句话：**DayTale 是照片日记，不是网盘。**

## 1.2 产品原则（与 iOS 代码一致）



1. **照片留在原地：** 系统图库（MediaStore）是图库，App 只持有引用（content URI）。

   把照片复制进沙盒只发生在用户拒绝媒体权限的降级路径（Photo Picker 副本）。

2. **上云要可控：** 自动备份默认开启、仅 Wi-Fi、只在 App 存活时执行；P0 不注册

   后台任务；一键可停，关掉后新瞬间只留在本机。

3. **人来主导，机器只做引导：** 永远不代替用户创建内容。

4. **契约复用优先：** 客户端适配现有服务端契约，**后端零改动**。

5. **原生质感：** 交互遵循 Android 平台习惯（Material 3 控件、预测式返回、系统

   Photo Picker），视觉延续暗色设计语言（令牌见 §7.4），不做第二套设计。

## 1.3 与既有版本的关系



| 层                            | Android V2.0 策略                                                    |
| ---------------------------- | ------------------------------------------------------------------ |
| 产品概念（Album / Moment / Photo） | 沿用 V1.0 §3；Photo 含「本地 / 已备份」两种来源                                   |
| 业务规则（隔离、统计、删除、回收站）           | 沿用 V1.0 §11；本地未备份瞬间不参与云端统计与回收站                                     |
| 后端 API / 错误码 / 分页            | 全部复用 Technical-Spec §9–§10，**零后端改动**                               |
| R2 Object Key / 上传链路         | 复用 Technical-Spec §11–§12 与 iOS 已落地的 JPEG 缩略图契约                    |
| 图片访问（`/img/*` 签名网关）          | 复用，仅服务已备份照片；本地照片不经过网络                                              |
| 客户端                          | 全新 Kotlin + Compose 工程，置于本仓库 `android/` 目录                         |
| 双端关系                         | 行为对位 iOS 代码实现；各自按平台习惯实现，不共享代码                                      |
| 旧上传队列                        | iOS 保留 `ImportCoordinator` 仅为消化升级前旧队列；**Android 全新安装，无旧队列，不实现该路径** |

# 02. 产品范围

## 2.1 P0 功能清单（对位 iOS 已实现能力）



| 模块     | 功能                                                                | iOS 代码对应                                            |
| ------ | ----------------------------------------------------------------- | --------------------------------------------------- |
| 认证     | 单登录页双模式：邮箱验证码（默认，未注册邮箱验证通过即注册）+ 密码；Bearer 会话持久化；首次验证码登录后强制设置密码    | `SignInView` / `AuthService` / `PasswordSheet`      |
| 图库     | 媒体权限三态、MediaStore 浏览（日期倒序）、系统缩略图、四列多选（序号即顺序，上限 30）                | `PhotoLibrary` / `LibraryPickerView`                |
| 精选     | 瞬间胶片条（横滑吸附、居中标题跟随）、查看 / 添加双按钮、插入飞入动效、备份状态徽标（五态）、设置精选              | `FeaturedView` / `MomentStrip` / `BackupBadge`      |
| 相册     | 2 列宫格（堆叠封面）、创建 / 编辑 / 删除、统计行、设为精选                                 | `AlbumsView` / `AlbumFormView` / `TimelineView`     |
| 时间线    | 相册内瞬间 2 列宫格、标题随滚动交接、描述截断展开、本地瞬间混排、云端删除对账提示                        | `TimelineView` / `TimelineEntry` / `DriftSheet`     |
| 瞬间（本地） | 本地创建 / 编辑 / 删除、eventDate 选择与 EXIF 预填、3 列照片网格、从瞬间移除 / 多选移除、备份按钮与进度        | `LocalMomentView` / `ImportSheet` / `MomentStore`   |
| 瞬间（云端） | 宫格（2 列瀑布流）/ 胶片双布局、捏合与按钮切换、编辑（标题 / 日期 / 描述 / 封面）、添加照片（本地孪生）、多选移除、删除入回收站 | `MomentView` / `EditMomentSheet`                    |
| 备份     | 单瞬间备份、自动备份（默认开、仅 Wi-Fi）、串行队列、失败退避、部分成功也发布                         | `BackupCoordinator` / `AutoBackupEngine`            |
| 照片浏览   | 本地查看器（翻页 / 缩放 / 下拉关闭，无操作栏）；云端查看器（分享 / 保存到相册 / 信息 / 删除）            | `LocalPhotoViewer` / `PhotoViewerView`              |
| 照片信息   | EXIF 面板：文件名 / 格式 / 尺寸 / 拍摄时间 / 设备 / 镜头 / 位置                       | `PhotoInfoSheet`（iOS 已实现，非 P1）                      |
| 分享     | 系统分享面板，分享原图文件（原图不可得时回退缩略图）                                        | `PhotoActions` / `ShareSheet`                       |
| 回收站    | 删除根列表 / 恢复 / 永久删除 / 清空（均二次确认）                                     | `TrashView`                                         |
| 设置     | 资料卡、偏好（精选相册 / 照片布局）、云端存储统计、备份设置页、回收站、本地缓存管理、检查更新（stable + beta 双渠道）、账号（密码 / 退出 / 注销） | `SettingsView` / `BackupSettingsView` / `CacheView` |
| 注销     | App 内注销：范围告知 + 输入「注销账号」+ 密码 + 滚动到底解锁                              | `AccountDeletionView`                               |
| 云端图缓存  | 签名无关缓存键、分级 LRU、账户隔离、删除失效                                          | `ImagePipeline` / `AccessURLStore`                  |
| 跨端一致性  | 本地 + 云端四元组归并、云端删除对账（仅 404 判定）                                     | `TimelineEntry.merge` / `DriftAuditor`              |
| 离线     | 相册 / 精选 / 时间线元数据快照 + 「离线・显示 X 的数据」横幅；本地瞬间全离线                      | `OfflineCache` / `OfflineBanner`                    |

## 2.2 P1 / P2 功能



| 优先级 | 功能                                    | 说明                                                                          |
| --- | ------------------------------------- | --------------------------------------------------------------------------- |
| P1  | 后台续传                                  | WorkManager + dataSync 前台服务，App 退后台 / 被杀后续传（iOS 同为 P1；Android 平台能力更成熟，可先落地） |
| P2  | 离线元数据编辑补发（outbox）                     | iOS 现状：云端瞬间编辑需网络，失败内联报错，**无 outbox**。Android 首版对齐现状，outbox 列为后续优化           |
| P2  | 引导式整理                                 | 按拍摄日期聚类建议拆分瞬间，用户确认                                                          |
| P2  | 去除位置信息开关                              | 备份时可选剥离 GPS（默认保留全部 EXIF）                                                    |
| P2  | 照片排序调整                                | 与 Web 端同步建设                                                                 |
| P2  | 浅色模式                                  | 需先扩展 UI-Spec 设计令牌（当前全线强制暗色）                                                 |
| P2  | 平板 / 折叠屏深度适配、Widget、Motion Photo / 视频 | 未来版本（横屏紧凑布局见 §7.3，属 P0）                                                     |

## 2.3 明确不包含（与 iOS 一致）



| 功能                           | 原因                                  |
| ---------------------------- | ----------------------------------- |
| 自动创建 / 自动聚类 Moment           | 机器推荐永远不代替人主动编辑                      |
| 全量自动备份整个相册                   | 备份对象只有用户创建的瞬间，不做整库镜像                |
| 云端作为照片的唯一副本                  | 本地才是唯一真相源；云端删除不影响系统相册               |
| 多人协作 / 社交 / 公开相册             | 沿用 V1.0 排除项                         |
| 视频与 Motion Photo 动态部分        | 只取静态照片                              |
| 管理台                          | 仅 Web 端提供                           |
| 旧版导入队列（ImportCoordinator 对位） | Android 无升级前旧队列，不实现                 |
| SAF 浏览、OTG / SD 卡独立图库        | 图库来源只有 MediaStore 主存储与 Photo Picker |

# 03. 相册访问与权限模型（Android 平台实现）

## 3.1 授权模型

产品叙事与 iOS 相同：**「照片留在你的相册里，我们只记住你选了哪些。」**

首次进入图库时先展示引导页说明用途，再请求系统权限。

Android 权限形态与 iOS 四态一一对位：



| Android 状态 | 系统版本与权限                                                       | App 能力                        | 对位 iOS           |
| ---------- | ------------------------------------------------------------- | ----------------------------- | ---------------- |
| 完全访问       | API 33+：`READ_MEDIA_IMAGES`；API 29–32：`READ_EXTERNAL_STORAGE` | 浏览全部图片、读原始数据                  | `.authorized`    |
| 部分访问       | API 34+：仅 `READ_MEDIA_VISUAL_USER_SELECTED`                   | 仅看到用户勾选的照片；「选择更多照片」入口         | `.limited`       |
| 拒绝         | 用户拒绝                                                          | 降级为系统 Photo Picker 逐次选择（§3.4） | `.denied`        |
| 未决定        | 首次进入                                                          | 引导页 → 用户点「允许访问相册」时再请求         | `.notDetermined` |



1. 最低系统 **Android 10（API 29）**，目标 / 编译 **API 35**。Scoped Storage 唯一模型。

2. API 34+ 同时申报 `READ_MEDIA_IMAGES` 与 `READ_MEDIA_VISUAL_USER_SELECTED`，

   系统弹窗原生提供「全部允许 / 选择照片 / 不允许」。

3. **保存到相册不需要任何权限**（API 29+ MediaStore `IS_PENDING` 自有插入）。

4. 权限被撤销时，本地瞬间与引用记录**不清除**，照片位置显示「不可访问」占位。

5. 不申请通知 / 相机 / 定位 / 追踪权限。

## 3.2 本地图库（P0）



1. `MediaStore.Images` 查询，按拍摄时间倒序（`DATE_TAKEN`，缺失回退 `DATE_ADDED`），

   仅图片；初始拉取最近 **3000** 张（对位 `PhotoLibrary.fetchLimit`）。

2. 网格缩略图用 `ContentResolver.loadThumbnail()`，目标尺寸按屏幕像素；

   预览降采样长边约 2048；原图按需读取字节。

3. 拍摄时间、尺寸从 MediaStore 列读取，不为读 EXIF 加载字节。

4. `ContentObserver` 增量刷新；图库变化时丢弃已失效的选中项（对位

   `LibraryPickerView.load` 的 available 过滤）。

5. 自建选择器（对位 `LibraryPickerView`）：四列网格、间距 3dp、圆角 2dp、

   选中 accent 3dp 描边 + 右上角 20dp 序号圆标（点选顺序即瞬间内顺序）、

   上限 30 张、底部「最多 30 张 / 已选 N 张」、部分访问态「选择更多照片」、

   每次点选轻触感。

## 3.3 部分访问（P0，API 34+）



1. 部分访问下仅返回已授权图片；引用过但不可访问的照片显示「不可访问」占位，

   不删除引用记录（对位 `MomentStore.missingRefs` / `MissingPhotoTile`）。

2. 「选择更多照片」：重新发起权限请求或走 Photo Picker 补充。

3. 补授权后引用自动恢复可见。

## 3.4 导入副本模式（P0，降级路径）



1. 系统 Photo Picker（AndroidX `PickVisualMedia`，零权限，上限 30）。

2. **Photo Picker URI 授权重启即失效**（与 iOS PHPicker 的关键差异）：选中项

   立即复制到 `filesDir/DayTaleLibrary/`（对位 iOS `LibraryFiles`，UUID 文件名

   保留扩展名），作为沙盒副本；该目录参与系统自动备份。

3. 降级模式下创建 / 编辑 / 备份全部可用。

4. **双入口常驻**（对位 `ImportSheet.picker`）：「从相册选择」（有权限时走自建

   网格）与「从文件选择」（Photo Picker，**无论权限状态都提供**，作为兜底）。

5. 拒绝权限后的说明页（对位 `PermissionDeniedView`）：「没有访问相册的权限」+

   「你仍然可以点『从文件选择』逐次挑照片，只是每次都要重新选。」+

   「打开系统设置」/「知道了」。

## 3.5 权限文案（以代码行为为准，不照抄 iOS 过时文案）

iOS `PermissionGuideView` 现文案写「备份默认关闭」，但代码实际默认

`autoBackupEnabled = true`（`BackupPreferences`）——**文案与行为不一致，属 iOS**

**待修文案**。Android 不得照抄，必须与实际行为一致：



| 位置        | 文案                                                    |
| --------- | ----------------------------------------------------- |
| 引导页标题     | 「用你自己的相册」                                             |
| 引导页副标题    | 「瞬间和相册是整理方式，照片本身留在你的相册里。」                             |
| 要点 1      | 「只读你挑中的照片」—— 不会扫描整个相册，也不会自己创建瞬间                       |
| 要点 2      | 「备份由你掌控」—— 自动备份默认开启、仅 Wi-Fi、只传你创建的瞬间，可随时关闭；关闭后照片只留在本机 |
| 要点 3      | 「随时可以收回」—— 在系统设置里改成「选择照片」或关闭，都不会删除已建的瞬间               |
| 按钮        | 「允许访问相册」/「暂不开启，每次手动选」                                 |
| Play 权限声明 | 核心功能为照片整理与日记，需要持久读取用户选择的照片；提供 Photo Picker 降级路径       |

Android 系统权限弹窗文案不可自定义，用途说明必须放在请求前引导页。

# 04. 瞬间与照片引用

## 4.1 创建流水线（P0，对位 `ImportSheet.startImport`）



```
图库多选（或 Photo Picker 降级）
  → 记录引用（MediaStore URI / 沙盒文件）
  → MomentStore.create：本地落库，立即上屏
  → （可选）备份：用户点按钮或自动备份泵派发
```



1. **创建瞬间零网络、零字节复制、零转码**（降级模式的沙盒复制除外）。

2. 标题可留空，默认「M 月 d 日的瞬间」（对位 `defaultTitle`）。

3. eventDate 预填：Photo Picker 路径取首张照片 `DateTimeOriginal`（含

   `OffsetTimeOriginal` 时区，避免二次偏移，对位 `ImageNormalizer.captureDate`）；

   用户可改。

4. 向已备份的云端瞬间添加照片：创建**本地孪生记录**（携带 `remoteMomentId`），

   新照片进入备份队列，下次备份该瞬间时增量上传（对位

   `MomentStore.append(_:toLocalTwinOfMoment:)`）。

## 4.2 本地数据模型（P0，逐字段对位 `LibraryModels.swift`）



```
MomentRecord {
  localId: String            // UUID，创建即生成
  remoteMomentId: String?    // 备份成功后才存在
  albumId: String            // 云端相册 id（相册保持云端实体）
  title: String
  eventDate: String          // YYYY-MM-DD
  details: String?           // 描述（注意：字段名是 details，不是 description）
  sortOrder: Int             // 默认 0
  createdAt: Long            // epoch 毫秒
  updatedAt: Long
}

PhotoRef {
  refId: String
  momentLocalId: String
  source: MEDIA_STORE | SANDBOX     // 对位 sourceRaw "photoKit"/"sandbox"
  mediaUri: String?                 // MEDIA_STORE 引用
  localFile: String?                // SANDBOX 文件名（DayTaleLibrary 目录下）
  remoteAssetId: String?
  backupState: NONE | QUEUED | UPLOADING | COMPLETING | DONE | FAILED
  pixelWidth: Int
  pixelHeight: Int
  capturedAt: Long?
  sortIndex: Int                    // 点选顺序
}
```



1. **没有持久化的 syncState 字段**（iOS PRD 的四态状态机是概念模型，代码不存）。

   展示状态由事实推导：

* `isBackedUp = remoteMomentId != nil`

* 「备份中」= 协调器当前正在处理该瞬间

* 「待备份 N 张」= `backupState != DONE` 的引用数

* 「失败」= 协调器 lastError

1. 照片来源解析优先级：**MediaStore 引用 > 沙盒文件 > 云端资产**—— 已备份的

   照片仍优先读本地原件（更快、且是原件，对位 `PhotoRef.source`）。

2. 同一张照片可被多个瞬间引用，引用记录独立。

3. **相册保持云端实体**：创建 / 编辑 / 删除需网络，列表有离线快照；瞬间只能

   创建在已存在的相册里。

4. 备份队列状态就存在 `PhotoRef.backupState` 上，**没有独立队列表**；暂存文件

   持久化存放（对位 iOS Application Support / ImportStaging），单张 complete

   成功即删。

## 4.3 删除语义（P0，严格按代码，三处各不相同）



| 操作      | 入口                       | 实际行为（iOS 代码）                                                                                |
| ------- | ------------------------ | ------------------------------------------------------------------------------------------- |
| 删除本地瞬间  | `LocalMomentView` 菜单     | **仅删本地记录 + 引用 + 沙盒文件**，不调任何云端 API；确认文案「只删除这里的记录，系统相册里的照片不会被删掉。」已备份的云端副本不受影响（云端行会继续出现在归并列表里） |
| 从瞬间移除照片 | `LocalMomentView` 照片长按   | **仅删本地引用**（`removeRef`），不调云端 DELETE；系统相册照片保留；已备份照片的云端资产也保留                                  |
| 批量移除照片  | 两个瞬间详情页右上「更多」→ 多选移除 | 进入选择态：取消 + 移除 N（空选禁用）；点选照片打勾、再点取消；确认「移除这 N 张照片？」。本地逐条 `removeRef`（仅删引用），云端逐条 `DELETE /api/assets/:id` → 回收站 7 天并失效缓存；部分失败提示「有 N 张没有移除成功」，已成功的不回滚 |
| 删除云端瞬间  | `MomentView` 菜单          | `DELETE /api/moments/:id` → 回收站 7 天；确认「瞬间和里面的 N 张照片会进入回收站，保留 7 天。」                          |
| 删除云端照片  | `PhotoViewerView`（云端瞬间内） | `DELETE /api/assets/:id` → 回收站 7 天 + 失效图片缓存；确认「照片会进入回收站，保留 7 天。」                            |
| 删除相册    | `TimelineView` 菜单        | `DELETE /api/albums/:id` → 回收站；确认含瞬间数与照片数                                                   |

> iOS PRD §12.2 曾拍板「从瞬间移除已备份照片时云端跟着进回收站」，
>
> **代码未实现**
> （
>
> `removeRef`
>
>  无云端调用）。Android 首版对齐代码现状；是否改为「跟着删」列为
> 待拍板决策（§12.2），不默认实现。

## 4.4 跨端一致性（P0，对位 `TimelineEntry.merge` / `DriftAuditor`）



1. 归并排序键（升序四元组）：

* 本地行：`(eventDate, record.sortOrder, createdAt毫秒, localId)`

* 云端行：`(eventDate, 0, createdAt毫秒, id)` —— **iOS 归并把云端 sortOrder**

  **恒取 0**（`MomentSummary` DTO 不含 sortOrder 字段）；Android 对齐此行为。

* 字符串比较用序数比较（与服务端 SQLite 二进制序一致）。

1. 本地记录 `remoteMomentId != null` 时**替代**云端同 id 行（covered 集合），

   避免重复；双指针归并，相等时本地行在前。

2. 「加载更多」仍由服务端游标驱动；本地行按位插入，不触发网络。

3. **云端对账**（`DriftAuditor`）：进入相册时逐个 `GET /api/moments/:id` 核对

   已备份瞬间，**每相册 5 分钟节流**；**仅 404 判定删除**，离线 / 5xx 不下结论；

   发现项在时间线顶部提示「有 N 个瞬间已在其他设备删除 / 照片还在这台手机上，

   只是云端副本没了。」→ `DriftSheet` 逐条让用户选「保留在这里」（本次会话不再

   提示）或「移除本机副本」；瞬间在云端重新出现时自动撤销发现项。**不自动删除。**

# 05. 备份链路

## 5.1 时序（P0，对位 `BackupCoordinator.backup`）



```
backup(momentLocalId)：
  1. ensureCloudMoment：remoteMomentId == null → POST drafts → 存 remoteMomentId
  2. prepare：逐张读原始字节 → 格式分流（§5.3）→ 生成缩略图 → 写暂存
     （全部读不出 → 报错「这些照片读不出来…」，不建 intents）
  3. 一次批量 upload-intents（pending = backupState != DONE 的引用）
  4. 串行逐张：PUT 原图 → PUT 缩略图（若有）→ complete → DONE → 删暂存
  5. publish（**部分成功也发布**：服务端校验 ≥1 ready；全部失败时 publish
     返回 409，错误展示在瞬间页）
```



1. 云端草稿在**第一次备份时**才创建；未发布草稿不出现在任何列表。

2. **失败重试不走 retry-upload**：下次备份该瞬间时，FAILED 引用重新 prepare、

   重新申报 upload-intents（服务端生成新 pending 资产，旧失败资产由 cron 清理）；

   DONE 引用跳过，不产生重复资产。`retry-upload` 端点仅 iOS 旧队列使用，

   Android 不实现旧队列，故不调用该端点。

3. 进度阶段（对位 `Phase`）：`idle / preparing / uploading(done, total) /`

   `publishing`；徽标进度映射：preparing 0.05、uploading 0.05 + 0.9 × 比例、

   publishing 0.97。

4. **没有暂停按钮**：关闭自动备份即停止派发下一个瞬间；正在传的一张允许完成。

## 5.2 契约复用（P0，零后端改动）



| 步骤     | 端点                                                          |
| ------ | ----------------------------------------------------------- |
| 创建云端草稿 | `POST /api/albums/:albumId/moments/drafts`                  |
| 批量上传意图 | `POST /api/moments/:momentId/assets/upload-intents`（单批 ≤30） |
| 直传 R2  | 预签名 PUT，Header 严格按签发值（Content-Type 等）                       |
| 确认完成   | `POST /api/assets/:assetId/complete`（幂等，可安全重发）              |
| 发布     | `POST /api/moments/:momentId/publish`（≥1 ready，幂等）          |

单张上限 50 MB。上传文件名 `photo-{sortIndex+1}.{ext}`，扩展名跟随上传 MIME

（对位 `prepare`）。原生无 CORS 约束。

## 5.3 格式转换（P0，对位 `ImageNormalizer`）

**转换只发生在备份时。不备份就永远不转码。**



| 输入 MIME                                    | 处理                       |
| ------------------------------------------ | ------------------------ |
| `image/jpeg` / `image/png` / `image/webp`  | **原样直传**，不重编码（EXIF 天然保留） |
| `image/heic` / `image/heif` / `image/avif` | 解码 → JPEG q0.9，全分辨率，方向转正 |
| 其他                                         | 单张失败，可读文案，不阻塞同批          |



1. **缩略图对每张照片都生成**（含原样直传的 JPEG）：JPEG q0.8、长边 ≤1600px、

   不携带元数据。生成失败可跳过，原图照常上传。

2. HEIC/AVIF 解码用 `ImageDecoder`，保留源色彩空间（不静默转 sRGB）。

3. 转码产物 EXIF 回写（AndroidX `ExifInterface`）：`DateTimeOriginal`、

   `OffsetTimeOriginal`、曝光参数、Make/Model、GPS；Orientation 归一为 1；

   像素尺寸字段同步为转正后尺寸。私有 MakerNotes 可能丢失（平台限制）。

4. **设备解码器差异是 Android 特有风险**：解码失败单张报错，不静默降级。

5. 本地浏览永远用系统原件，转码产物只服务上传。

## 5.4 备份队列与网络策略（P0，对位 `AutoBackupEngine` / `UploadPolicy`）



1. 队列状态在 `PhotoRef.backupState`：`NONE →（暂存）→ QUEUED → UPLOADING →`

   `COMPLETING → DONE / FAILED`；重启后从非终态恢复。

2. **串行逐瞬间、逐张上传**；积压按创建时间最旧优先。

3. 「仅 Wi-Fi」默认开启（对位 `UploadPolicy.wifiOnly` 默认 true）；判定语义是

   **非计费网络**（iOS `!isExpensive`，含热点算计费）→ Android 用

   `NetworkCapabilities.NOT_METERED`。**手动备份同样受此门控**，不满足时报

   「已开启『仅 Wi-Fi 备份』，连上 Wi-Fi 后再试。」

4. 同一瞬间失败后 **300 秒退避**；手动「立即备份」越过退避。

5. 泵触发点（对位 `pump()` 调用处）：App 启动 / 登录、任一本机写入

   （`MomentStore.onPersist`）、网络恢复、进入精选页（徽标 `.task`）、进入

   备份设置页。P0 不注册 WorkManager。

6. 状态流：`idle / waiting(等网络 | 等 Wi-Fi) / running(progress)`；

   状态文案对位 `statusText`（「正在准备照片…」/「正在上传 x/y 张…」/

   「正在发布瞬间…」/「全部已备份」/「有 N 个瞬间备份失败」）。

7. 备份进度 UI 与浏览完全解耦。

## 5.5 备份提醒（P0，对位 `BackupNudge` + `FeaturedView.maybeNudgeBackup`）

**仅自动备份关闭时生效**（调用处先判 `!autoBackupEnabled`）。



| 条件（全部满足才弹）           | 说明     |
| -------------------- | ------ |
| 未永久静默 且 累计弹窗 < 3 次   | 全局限频   |
| 至少建过 1 个瞬间 且 存在未备份瞬间 | 没内容不打扰 |
| 首次弹窗（count == 0）     | 无张数门槛  |
| 后续弹窗：待备份照片 ≥ 30 张    | 量小不打扰  |
| 距上次弹窗 ≥ 14 天         | 冷却     |

弹窗文案（对位代码）：标题「想让这些瞬间在网页也能看到吗？」，正文「备份是

手动的：只有你点了备份，那个瞬间的照片才会离开这台手机。没备份的瞬间只在这里。」

按钮「知道了」/「不再提醒」（永久静默）。

## 5.6 备份状态徽标与面板（P0，对位 `BackupBadge` / `BackupSheetView` / `BackupSettingsView`）

**徽标是五态图标按钮，不是进度环**（iOS PRD 的「圆环 / 呼吸云 / 对勾」描述与

代码不符，以代码为准）：



| 模式      | 图标语义        | 动效                         |
| ------- | ----------- | -------------------------- |
| running | 云 + 上箭头（实心） | 持续轻微脉冲（1.0 ↔ 1.06，0.8s 往返） |
| waiting | 同上，55% 不透明度 | 静态（等待不是错误，不做焦虑动效）          |
| success | 云 + 对勾（实心）  | 进入时单次弹跳（1.22 → 1，0.45s）    |
| failure | 云 + 叉       | 进入时单次弹跳                    |
| off     | 云 + 斜线      | 静态                         |

单色白（不占用 accent），18dp 图标置于 44dp 圆形玻璃质感按钮内（Android 用

抬升面圆盘对位 iOS < 26 的 fallback，见 §7.4）。点击展开备份面板。

**备份面板**（对位 `BackupSheetView`）：状态句 + 详情行（失败原因 / 等待原因 /

上次成功时间）、进度条（当前瞬间上传进度或整体瞬间比例）、「已备份 X/Y 个瞬间・

待传 N 张」、两个开关（自动备份 / 仅 Wi-Fi 备份）、「立即备份」按钮、脚注

「备份只上传你创建的瞬间，不会上传整个相册。系统相册里的照片不会被改动或删除。」

**没有逐张失败重试列表，没有暂停按钮。**

**备份设置页**（对位 `BackupSettingsView`）：状态句、三张统计卡（已备份 X/Y 个

瞬间 / 待备份 N 张・M 个瞬间 / 本机副本字节数）、两个开关、「立即备份剩下的

瞬间」按钮、边界说明段（没备份只在这台手机 / 只传瞬间不传整库 / 云端删除不删

系统相册）。

## 5.7 多设备与 Web 的边界（P0）



1. 设置页常驻状态：「已备份 X / Y 个瞬间」；有待备份时「N 个瞬间还没备份・

   M 张照片待传」。

2. Web 只统计已备份内容，不做跨端「还有 N 张未备份」提示。

3. 配额只统计云端字节；设置页「云端存储」三卡：已使用 / 上限、照片张数、

   上传中（待传张数 + 字节）。配额错误展示服务端文案，不静默重试。

## 5.8 自动备份（P0）

默认开启、仅 Wi-Fi。行为细节见 §5.4。App 进程被杀即停（P0 接受），回前台恢复；

P1 WorkManager 补后台续传。

# 06. 认证与后端契约

## 6.1 登录与注册（P0，对位 `SignInView` / `AuthService`）

**没有独立注册页。** 单登录页双模式（对位 Sign PRD V1.1「验证码登录即注册」）：



1. **邮箱验证码模式（默认）**：发送验证码

   `POST /api/auth/email-otp/send-verification-otp`（`{ email, type: "sign-in" }`）

   → 验证 `POST /api/auth/sign-in/email-otp`（`{ email, otp }`）。未注册邮箱

   验证通过即完成注册（服务端 `/sign-up/email` 已禁用，不得调用）。

2. **密码模式**：`POST /api/auth/sign-in/email`（`{ email, password }`）。

3. 会话校验：`GET /api/auth/get-session`（返回 user 或 null）。

4. **Origin 头**：所有 `/api/auth/*` 请求携带 `Origin: daytale://app`

   （服务端 Better Auth `trustedOrigins` 白名单已含该值，原生无浏览器 Origin，

   必须手动附加，否则 CSRF 校验拒绝）。Android 沿用同一值。

5. **token 来源**：优先取响应体 `token` 字段（原始 token）；缺失时回退

   `set-auth-token` 响应头。两者皆无 → 报「登录成功但没有拿到会话凭证，请重试。」

6. token 存 Keystore 加密存储（对位 iOS Keychain：`AfterFirstUnlock` 可访问性、

   服务名 `top.luckysuxin.daytale`、账户 `session-token`）。

7. 登录页脚注：「登录即表示同意《用户协议》与《隐私政策》」，链接指向

   `{baseURL}/terms`、`{baseURL}/privacy`（对位 `LegalFooter`）。

8. 品牌头：DayTale 字标 + 「Every day has a story.」+「把日子，留成故事。」

## 6.2 强制设置密码（P0，对位 `RootView` 密码门 + `PasswordSheet`）



1. 验证码首次注册的账号 `passwordSet == false`：登录后立即弹出**不可关闭、**

   **不可滑走**的设置密码页（对位 `required: true`）。

2. 新密码 ≥ 8 位 + 二次确认一致；已有密码的账号修改时需当前密码。

3. **未设置密码前，退出登录与注销账号均禁用**，设置页提示「先设置密码，才能

   退出登录与注销账号」。

## 6.3 会话生命周期（P0，对位 `AppModel`）



```
启动 → Splash（字标 + 进度）→ 读 token
  ├─ 无 token → 登录页
  └─ 有 token → get-session
       ├─ 有效 → 主界面：设置图片管线 accountId、重置 AccessURLStore、
       │         拉 security/passwordSet 与 settings/photoLayout、
       │         恢复备份队列、泵自动备份
       ├─ 401 → 丢弃 token → 登录页
       └─ 网络失败 → 登录页（保留 token，下次启动重试）
```



1. **没有全局 401 拦截器**（iOS 代码现状）：业务请求 401 映射为可读错误

   「登录已失效，请重新登录。」展示在页面内；会话有效性在启动时校验；

   退出登录只由用户在设置页主动触发。Android 对齐此行为（全局拦截列为可选

   增强，不属基线）。

2. 退出登录确认文案：「本地缓存的照片会被清除，云端数据不受影响。」

   清理范围：token、图片磁盘 / 内存缓存、AccessURLStore、离线快照；

   **本地瞬间与引用记录保留**（重新登录恢复）。

3. 登录后读不到用户资料 → 丢弃 token，报「无法读取账号信息，请重新登录。」

## 6.4 后端改动清单

**无。** Bearer、JPEG 缩略图契约、注销账号 + cron、验证码登录即注册均已上线。

Android 不新增端点 / 错误码 / Schema / CORS。发现契约缺口先记录评审，不顺手改后端。

## 6.5 Kotlin API 层（P0）



1. 手写 `kotlinx.serialization` DTO + OkHttp 薄 client；信封

   `{ data, meta? }` / `{ error: { code, message, details } }`；Better Auth

   端点不走信封（原始 JSON）。

2. DTO 以 Technical-Spec §10 与 iOS `Models.swift` 为对照；

   `GET /api/settings` 返回 `{ featuredAlbumId, photoLayout, storage }`，

   **storage 统计内联在 settings 里**（对位 `SettingsPayload`），另有

   `GET /api/settings/security` → `{ passwordSet }`。

3. 错误码完整覆盖 Technical-Spec §9；未知 code 归入通用错误；客户端 PUT

   非 2xx 映射为 `UPLOAD_FAILED`（客户端伪码，非服务端错误码，对位 `APIError`）。

4. 游标分页：cursor 无效按错误处理，不回退首页。

5. 超时：普通请求 30s、资源请求 120s（对位 `timeoutIntervalForRequest/Resource`）。

## 6.6 注销账号（P0，对位 `AccountDeletionView`）



1. Play 政策硬性要求，首版即含。

2. 流程：设置页入口（`passwordSet != true` 时禁用）→ 范围告知（账号与登录信息 /

   全部相册瞬间照片 / 云端原图与缩略图 / 回收站内容与浏览偏好）→

   「删除不可恢复，没有冷静期。账号会立即无法登录，照片会在 7 个工作日内从

   服务器与对象存储中清理完毕。」→ **滚动到底解锁** → 输入「注销账号」+

   当前密码 → `POST /api/account/delete`。

3. 成功后：清空暂存（`ImportStaging.purgeAll` 对位）→ 常规登出清理。

   **注销不触碰系统相册**；本地瞬间记录随注销清除，文案说清。

# 07. 信息架构与页面

## 7.1 导航结构（P0，对位 `RootView`）



1. 单 Activity + Navigation Compose；底部导航三 Tab：**精选 / 相册 / 设置**

   （图标语义：sparkles /rectangle.stack/gearshape，accent 着色）。

2. 相册 → 时间线 → 瞬间 → 查看器逐级 push；**时间线与瞬间页隐藏底部栏**

   （对位 `.toolbar(.hidden, for: .tabBar)`）。

3. **横屏紧凑布局**（对位 `CompactTabRail`）：底部栏隐藏，右缘 76dp 竖向玻璃

   质感 Tab 栏；精选页徽标移入 Tab 栏列；相册 / 时间线网格 2 列 → 4 列。

4. 查看器全屏呈现，支持下拉关闭；全链路预测式返回。

5. 图库入口：**不是相册 Tab 顶部入口**（iOS PRD 描述与代码不符）。实际入口：

   精选页「添加」按钮、时间线菜单「添加瞬间」、云端瞬间菜单「添加照片」，

   均打开 ImportSheet 对位页（双选择器入口，§3.4）。

## 7.2 页面清单（对位 iOS 实际页面）



| Android 页面               | iOS 对应                                         | 要点                                                     |
| ------------------------ | ---------------------------------------------- | ------------------------------------------------------ |
| SignIn                   | `SignInView`                                   | 单页双模式（验证码默认 / 密码），无独立注册页                               |
| PasswordGate             | `PasswordSheet(required)`                      | 强制设置密码，不可关闭                                            |
| Featured                 | `FeaturedView`                                 | 字标 + 徽标、焦点标题、胶片条、查看 / 添加、插入动效、提醒弹窗                     |
| Albums                   | `AlbumsView`                                   | 「我的相册」衬线大标题 + 玻璃圆加号、统计行、2 列卡片、加载更多                     |
| AlbumTimeline            | `TimelineView`                                 | 标题交接、描述截断展开、对账提示条、菜单（添加 / 编辑 / 精选 / 删除）、2 列混排卡片        |
| Moment（云端）               | `MomentView`                                   | 瀑布流宫格 / 横向胶片双布局、捏合 + 按钮切换、编辑 / 添加 / 多选移除 / 删除菜单        |
| Moment（本地）               | `LocalMomentView`                              | 3 列方格、仅本机 / 已备份胶囊、备份按钮 + 进度、移除照片长按菜单、多选移除             |
| NewMoment / Append       | `ImportSheet`                                  | 双选择器、4 列预览、标题 + 日期（新建时）、保存即本地落库                        |
| EditMoment               | `EditMomentSheet`                              | 标题 / 日期 / 描述 / 封面选择（「自动」+ 缩略图横排），PATCH 全量字段            |
| PhotoViewer（云端）          | `PhotoViewerView`                              | 翻页 / 缩放 / 下拉关闭、左上关闭、右上 N/M 计数、底部四操作（分享 / 保存 / 信息 / 删除） |
| PhotoViewer（本地）          | `LocalPhotoViewer`                             | 翻页 / 缩放 / 关闭，**无操作栏**（代码现状）                            |
| PhotoInfo                | `PhotoInfoSheet`                               | EXIF 面板（读原图字节）                                         |
| BackupSheet              | `BackupSheetView`                              | 状态 + 进度 + 双开关 + 立即备份                                   |
| BackupSettings           | `BackupSettingsView`                           | 三统计卡 + 双开关 + 立即备份 + 边界说明                               |
| MediaAccessNotice        | —（iOS 为系统弹窗 + 设置入口）                            | 用图页面内一行提示 + 动作：允许 / 允许全部 / 去开启；不进设置页              |
| LibraryPicker            | `LibraryPickerView`                            | 四列序号多选                                                 |
| Trash                    | `TrashView`                                    | 删除根列表、恢复 / 永久删除 / 清空                                   |
| Settings                 | `SettingsView`                                 | 资料卡、偏好、云端存储、备份、回收站、缓存、账号、版本号                           |
| Cache                    | `CacheView`                                    | 总量 + 缩略图 / 原图分卡 + 清理确认 + 结果反馈                          |
| AccountDeletion          | `AccountDeletionView`                          | 范围 + 滚动解锁 + 短语 + 密码                                    |
| DriftSheet               | `DriftSheet`                                   | 「已在云端删除」逐条保留 / 移除                                      |
| AlbumDescription         | `AlbumDescriptionSheet`                        | 描述全文 + 统计行                                             |

空状态 / 错误状态 / 确认弹窗文案基线以 iOS 代码为准（§4.3、§5.6、§6 已列关键文案）。

## 7.3 关键原生交互（P0，参数对位代码）



1. **胶片条**（精选与云端瞬间页共用同一套解析函数，对位 `FilmReel` /

   `filmSnapIndex` / `filmFrameSize` / `filmEdgeInset`）：

* 横向滚动，一次甩动（释放速度 ≥ 300pt/s 对位值）至少沿手指方向前进一帧、

  永不回退；慢速释放吸附最近帧。

* 帧尺寸由封面比例决定：横图宽 = min (高 × 比例，宽度预算)，竖图高固定；

  比例下限 0.4；两端留白 = (视口 − 端帧宽)/2，首尾帧可居中。

* 深度衰减：`exp(-distance/700)`，最小缩放 0.58、最小不透明度 0.42；

  帧间距 4dp。

* 精选页胶片高 = clamp (屏幕长边 × 0.38, 330, 380) dp，横屏 210dp，

  焦点帧宽 ≤ 70% 条宽；瞬间页胶片高 = clamp (长边 × 0.3, 180, 300) dp。

* **卡片只用于滑动浏览，点击不打开**；打开靠「查看」按钮（精选）或

  点帧打开查看器（瞬间页）。

* 焦点切换轻触感，≥100ms 节流，插入槽位 id 与 nil 不算切换

  （对位 `StripHaptic`）。

1. **插入瞬间动效**（对位 `FeaturedView.openInsert/closeInsert` + `InsertMotion`）：

   添加按钮按下触感 → 胶片无动画吸附槽位到中心 → 80ms 稳定 → 按钮矩形

   弹簧飞入槽位（open: response 0.46 /damping 0.86）→ 落地后真实槽位接管 →

   200ms 后装饰显现（0.3s easeOut）；取消回卷更快（close: 0.34 / 0.9）；

   点击空白处取消；系统动画缩放为 0 时全部瞬时。

2. **标题交接**：页内标题随滚动淡出、顶栏标题淡入，阈值 scrollOffset/36

   （对位 `titleCollapsed`）。

3. **布局捏合**（对位 `MomentLayoutPinch`）：宫格 → 胶片 scale ≥ 1.15，

   胶片 → 宫格 scale ≤ 0.85，仅手势结束判定；顶栏按钮一键切换；切换触感。

4. **云端瞬间宫格**：2 列瀑布流，自然比例，间距 2dp、圆角 3dp（对位 `masonry`）。

5. **本地瞬间网格**：3 列方格，间距 8dp、圆角 6dp；不可访问占位「不可访问」。

6. **查看器**：HorizontalPager + 双指缩放 + 双击放大 + 下拉关闭；云端查看器

   底部四操作（46dp 圆钮、黑 45% 底）、操作结果胶囊提示、删除二次确认；

   相邻 ±1 张预载（先批量签名再请求，对位 `preloadNeighbours`）。

7. **备份徽标**：五态见 §5.6；运行态脉冲、成功 / 失败单次弹跳、等待 / 关闭静态。

8. **删除操作**：确认弹窗 + 成功 / 失败触感（对位 `.sensoryFeedback`）。

9. **下拉刷新**：精选 / 相册 / 时间线 / 瞬间 / 回收站均支持（对位 `.refreshable`）。

## 7.4 视觉规范（P0，逐值对位 `Theme.swift` / `Components.swift` / `CoverStack.swift`）



| 令牌       | 色值              | 说明                                   |
| -------- | --------------- | ------------------------------------ |
| `paper`  | `#000000`       | 页面底色                                 |
| `raised` | `#212121`       | 卡片抬升面（原生端对 Web `#0f0f0f` 的既定偏离，双端一致） |
| `ink`    | `#FFFFFF`       | 主文字                                  |
| `muted`  | `#757575`       | 次级文字                                 |
| `line`   | `#E6E6E6` @ 10% | 发丝线                                  |
| `accent` | `#AD5DF4`       | 唯一品牌紫                                |
| `danger` | `#FF453A`       | 破坏性操作与失败                             |



1. **强制暗色**（对位 Info.plist `UIUserInterfaceStyle = Dark`），不跟随系统浅色。

2. 圆角：卡片 20dp、按钮 / 输入框 12dp、胶片帧 12dp、瀑布流 4dp、选择器 2dp。

3. 标题与正文均用系统无衬线（不内置中文衬线字体，iOS 侧同步去掉 `.serif`）；

   字标 Montserrat-Bold 随包内置（与 iOS 同一字体文件）。

4. **玻璃圆钮**（对位 `GlassCircle`）：iOS 26 用系统 Liquid Glass，低版本回退

   抬升面圆盘。**Android 无系统玻璃 API，统一用抬升面圆盘 + 发丝描边**，

   不引入第三方模糊玻璃库。

5. **堆叠封面**（对位 `CoverStack`）：前三张照片扇形堆叠 —— 前卡 46% 边长、

   后卡 36%、±7° 旋转、水平偏移 23%、下沉 6%、内圆角 3.5%、白 22% 2dp 发丝描边、

   无阴影、托盘 = raised；空位用占位图 `https://cdn.luckysuxin.top/example-phone.jpg`。

6. 本地瞬间卡片左上角「仅本机」胶囊（iphone 图标语义、黑 45% 底）；

   日期 eyebrow 10sp tracking 1.4、标题 17sp 两行、张数 11sp。

7. Material 3 组件用上述令牌覆盖，禁用 Material You 动态取色。

# 08. 图片加载与缓存

## 8.1 三条加载路径（P0，对位 `AssetImageProvider`）



| 来源            | 缩略图                      | 原图         | 网络 |
| ------------- | ------------------------ | ---------- | -- |
| MediaStore 引用 | 系统缩略图，目标 **400px**（保持比例） | 全分辨率解码     | 无  |
| 沙盒副本          | 降采样 400px                | 降采样 2048px | 无  |
| 云端资产          | 签名网关 + 自建管线              | 同左（缓存文件复用） | 有  |



1. 本机照片永不经过网络；已备份照片仍优先本地原件（§4.2）。

2. 云端加载顺序：磁盘缓存 → 列表自带签名 URL → 失败时经 AccessURLStore

   **重签一次**再试 → 仍失败则放弃（不循环）。

3. 非网关 URL（CDN 占位图等）走直连加载，不入账户缓存（对位 `AssetSource.direct`）。

4. 图片视图按**资产身份**（而非签名 URL）驱动刷新，重签不闪占位

   （对位 `RemoteImage.task(id: source.identity)`）。

## 8.2 云端照片的平台差异（P0）



1. Google Photos「释放空间」后的纯云端照片**不出现在 MediaStore**，App 无法

   引用；不做绕过（不接 Google Photos API）。

2. Android 备份链路**没有 iCloud 回源等待**环节；MediaStore 字节读取失败按

   「不可访问」占位处理。

## 8.3 云端图缓存（P0，对位 `ImagePipeline`）



1. 缓存键：`{accountId}_{URL路径，/ 替换为 _}`—— 路径含

   `albums/{albumId}/moments/{momentId}/assets/{assetId}.{ext}` 与

   `thumbnails/originals` 段，**天然剥离签名查询参数**；缩略图层以路径含

   `thumbnails` 段区分。

2. 预算：缩略图 200 MB、原图 300 MB、合计 500 MB 软上限。

3. 淘汰（对位 `enforceBudgets`，5 秒节流）：先淘汰原图至自身预算 → 再按合计

   淘汰原图 → 再淘汰缩略图至自身预算 → 最后按合计淘汰缩略图；LRU 按文件

   mtime，读取即 touch。

4. 单张原图 > 25 MB 只展示不落盘；**导出 / 保存 / 分享读取字节不写缓存**

   （对位 `data(for:)`）。

5. 失效：按 assetId /momentId/albumId **子串匹配缓存键**删除对应条目

   （对位 `invalidateAsset/Moment/Album`）；登出 / 换账号整目录清空 + 内存清空。

6. 内存缓存按解码像素字节计成本；同键在途请求去重。

7. 设置页缓存管理：总量 + 缩略图 / 原图分卡、清理确认「只删除本机缓存的图片副本，

   不会影响云端照片。」、结果反馈「已清理 X。」

## 8.4 签名 URL 管理（P0，对位 `AccessURLStore`）



1. 内存表 `assetId|variant → URL`；列表页加载后 `warm` 整页（缺失或距过期

   < 60s 的批量重签）；单张失败 `refresh` 重签一次。

2. `POST /api/assets/access-urls`，单批 ≤ 200，分块；在途同键去重；

   **签名失败静默**（继续用列表自带 URL 或占位，不报错打断浏览）。

3. `exp` 为 Unix 秒（查询参数）；服务端 TTL 300s。

4. 登出清空。

## 8.5 预加载（P0，对位 `PreloadPolicy`）



1. 允许条件：非计费网络 且 非低电量（对位 `!isExpensive && !isLowPower`）。

2. 查看器预载相邻 ±1 张原图，先批量签名再请求。

3. 本地网格依赖系统缩略图缓存，不自建预取文件。

## 8.6 离线能力（P0，对位 `OfflineCache` / `OfflineBanner`）



1. 本地瞬间与照片完全离线可用。

2. 云端元数据快照：相册首页（`albums.first`）等关键响应 JSON 落盘，mtime 即

   保存时间；离线时展示快照 + 横幅「离线・显示 X 的数据」（相对时间）。

3. **云端瞬间元数据编辑需网络**（iOS 现状无 outbox）：失败内联报错，不静默排队。

4. 登出清除快照。

# 09. 非功能需求



1. **性能：** 本地瞬间创建到上屏 < 300 ms；千张级网格滚动不掉帧（中端机基准）；

   查看器首帧不等网络；冷启动到可交互 < 2 s。

2. **稳定：** 备份队列在杀进程、断网、切后台后可恢复；不丢暂存文件。

3. **兼容：** minSdk 29 /target 35；手机优先，横屏紧凑布局 P0（§7.1）；

   手势导航 / 三键导航、预测式返回正常。

4. **隐私：** 权限用途文案与行为一致（§3.5）；不上传未备份照片；无第三方

   数据收集 SDK。

5. **流量：** 本地浏览零流量；备份默认仅 Wi-Fi（非计费网络）；云端看图只用

   缩略图，原图按需。

6. **存储：** 本地不复制照片（降级模式除外）；沙盒副本与暂存目录在设置页可见。

# 10. 里程碑与验收

## 10.1 里程碑



| 阶段       | 交付                                                        | 验收口径                                         |
| -------- | --------------------------------------------------------- | -------------------------------------------- |
| M1 骨架与认证 | 工程骨架、令牌、导航、单页双模式登录、Origin 头、强制密码门、会话恢复                    | 验证码注册→强制设密码→登录态全流程；401 文案正确                  |
| M2 本地图库  | 权限三态、MediaStore 浏览、本地创建（引用模型）、3 列网格、本地查看器                 | 飞行模式创建浏览完整可用；拒绝权限后 Photo Picker 路径可用且重启后副本仍在 |
| M3 本地组织  | 相册 / 时间线、四元组归并（云端 sortOrder=0）、编辑、移除引用、对账提示               | 混排正确；云端删除提示不自动删本地                            |
| M4 备份    | 队列、HEIC/AVIF 转码 + EXIF、缩略图（每张）、首备建草稿 + 部分成功发布、自动泵、五态徽标、退避 | 30 张全过；杀进程恢复；Web 可见已备份内容                     |
| M5 完整管理  | 云端瞬间双布局、查看器四操作、信息面板、分享、回收站、设置、缓存、注销                       | 与 iOS 行为逐项对齐                                 |
| M6 内测与上架 | 打磨、真机矩阵、Play 合规材料                                         | 自用稳定两周无数据问题                                  |

## 10.2 Google Play 合规清单



1. App 内注销（§6.6）+ 网页端注销入口链接。

2. Photo and Video Permissions 政策声明：核心用途 + 持久引用必要性 + 降级路径。

3. Data Safety 表单如实申报（邮箱、用户照片；传输加密；可删除）。

4. 权限引导文案与实际行为一致（**不得照抄 iOS「备份默认关闭」过时文案**）。

5. 自动备份默认开启的披露：设置页可见开关与说明；仅前台、仅 Wi-Fi、一键可停。

   审核退路：默认值可配置改关。

6. target API 满足 Play 当年要求。

## 10.3 P0 总验收标准



1. **本地优先：** 断网 / 飞行模式可创建、浏览、编辑、移除引用，无错误弹窗。

2. **零隐式上传：** 自动备份关闭时抓包无照片字节外传。

3. **权限叙事：** 引导页文案与行为一致；拒绝后 Photo Picker 路径完整可用。

4. **备份可控：** 单瞬间备份可重试；部分成功也发布；失败不影响本地使用。

5. **EXIF 保真：** 必保字段逐项一致，Orientation 归一，色彩无肉眼偏移。

6. **队列可靠：** 杀进程 / 断网后恢复，无重复资产、无孤儿暂存。

7. **缓存正确：** 重签命中缓存；登出清空；云端删除失效。

8. **删除语义：** 三处删除行为与 §4.3 表逐项一致。

9. **双端一致：** 同账号 iOS / Android / Web 已备份内容与排序一致。

# 11. 测试策略



1. **JVM 单测：** 四元组归并（含云端 sortOrder=0、同 eventDate 边界、covered

   替代）、备份状态推导、DTO 信封与错误码、缓存键与淘汰顺序（KB 级预算）、

   提醒限频、胶片吸附函数（`filmSnapIndex` 对位纯函数）。

2. **仪器测试：** Room 迁移；MediaStore 三态权限；EXIF golden file（GPS /

   Orientation ≠ 1 / Display P3 / DateTimeOriginal / OffsetTimeOriginal），

   ≥2 厂商设备；AVIF 解码路径。

3. **集成测试：** 对本地 Worker（`pnpm dev`）跑登录→创建→备份→publish→Web

   可见全链路；测试账号隔离（本地 dev R2 为远程生产桶，见仓库 AGENTS §6）。

4. **真机清单：** 三权限 × 全链路；系统相册删照片后占位；30 张满批；弱网重签；

   备份中杀进程 / 切后台 / 断网；关备份抓包；千张网格性能；缓存清理与登出隔离；

   横屏紧凑布局；动画缩放 0 无障碍路径。

# 12. 平台差异与决策记录

## 12.1 Android 与 iOS 的既定差异（实现时不得「拉齐」）



| #  | 项            | iOS                        | Android                       | 原因                      |
| -- | ------------ | -------------------------- | ----------------------------- | ----------------------- |
| 1  | 降级选择器持久性     | PHPicker 结果复制进沙盒           | Photo Picker URI 重启失效，必须复制进沙盒 | 平台授权模型                  |
| 2  | 云端原图回源       | iCloud 优化存储需回源             | 纯云端照片不进 MediaStore，无回源        | 平台图库边界                  |
| 3  | 保存到相册权限      | 需 add-only 授权              | 无需权限                          | Scoped Storage          |
| 4  | HEIC/AVIF 解码 | ImageIO 全设备一致              | ImageDecoder 依赖设备解码器          | 碎片化                     |
| 5  | 注销优先级        | P1（上架前）                    | P0（首版即含）                      | Play 政策 + 后端已就绪         |
| 6  | 后台续传         | 未做（P1）                     | WorkManager（P1，可先落地）          | 平台能力                    |
| 7  | 动效降级         | Reduce Motion              | 系统动画时长缩放 = 0                  | 平台无障碍                   |
| 8  | 最低系统         | iOS 18                     | Android 10（API 29）            | 升级率 + Scoped Storage 起点 |
| 9  | 玻璃质感         | iOS 26 Liquid Glass        | 抬升面圆盘 fallback                | 无系统玻璃 API               |
| 10 | 旧上传队列        | 保留 ImportCoordinator 消化旧队列 | 不实现                           | 全新安装无旧队列                |
| 11 | Wi-Fi 判定     | `!isExpensive`（蜂窝 / 热点计费）  | `NOT_METERED`                 | 平台语义对位                  |

## 12.2 待锁定决策



| # | 决策项                 | 本文默认（= iOS 代码现状）        | 备注                                |
| - | ------------------- | ----------------------- | --------------------------------- |
| 1 | minSdk              | 29                      | 更旧设备需评审旧存储代价                      |
| 2 | 「从瞬间移除」已备份照片是否云端跟着删 | **不跟删**（代码现状：仅删本地引用）    | iOS PRD 曾拍板跟删但未实现；如需跟删须双端同步改，单独评审 |
| 3 | 自动备份默认状态            | 开启（仅 Wi-Fi）             | 审核退路可配置改关                         |
| 4 | 备份并发                | 1（串行）                   | 观察后再优化                            |
| 5 | 全局 401 拦截           | 不做（对齐 iOS：页面内报错 + 启动校验） | 可选增强，不属基线                         |

## 12.3 iOS PRD 与代码的差异清单（本文已按代码修正）



| #  | iOS PRD 说法         | 代码实际                                        | 本文处理         |
| -- | ------------------ | ------------------------------------------- | ------------ |
| 1  | 独立注册流程             | 验证码登录即注册，`/sign-up/email` 禁用                | §6.1 单页双模式   |
| 2  | 徽标「圆环 / 呼吸云 / 对勾」  | 五态图标按钮（运行脉冲 / 等待静态 / 成功失败弹跳 / 关闭）           | §5.6         |
| 3  | 备份面板可暂停、逐张重试       | 无暂停、无逐张列表；重试靠再次备份                           | §5.1 / §5.6  |
| 4  | 元数据编辑离线 outbox 补发  | 无 outbox，编辑需网络、内联报错                         | §8.6 / P2    |
| 5  | 从瞬间移除已备份照片云端跟着进回收站 | `removeRef` 仅删本地引用                          | §4.3 / §12.2 |
| 6  | 任何 401 全局清会话回登录页   | 无全局拦截；401 页面内报错，启动校验会话                      | §6.3         |
| 7  | 信息面板 / 分享列 P1      | 均已实现（PhotoInfoSheet / ShareSheet）           | 移入 P0        |
| 8  | 相册 Tab 顶部「从相册挑选」入口 | 入口在精选「添加」/ 时间线菜单 / 瞬间菜单                     | §7.1         |
| 9  | 权限引导「备份默认关闭」       | 代码默认自动备份开启                                  | §3.5 文案按行为重写 |
| 10 | 瞬间页「竖向胶片」          | 横向 FilmReel（与精选同机制）                         | §7.3         |
| 11 | 归并使用服务端 sortOrder  | 云端行 sortOrder 恒取 0（DTO 无该字段）                | §4.4         |
| 12 | syncState 四态持久化    | 无该字段，状态由事实推导                                | §4.2         |
| 13 | 失败重签走 retry-upload | 新路径重新 prepare + 新 intents；retry-upload 仅旧队列 | §5.1         |
| 14 | 预览长边 2048          | 云端 / 本地原图全分辨率，沙盒原图 2048，缩略图 400px           | §8.1         |

## 12.4 剩余风险



| # | 项                | 说明                 | 默认倾向                     |
| - | ---------------- | ------------------ | ------------------------ |
| 1 | 系统相册删除致引用失效      | 占位 + 恢复引导          | 接受                       |
| 2 | HEIC/AVIF 解码厂商差异 | 单张失败不阻塞；多厂商夹具验证    | 接受                       |
| 3 | MakerNotes 丢失    | ExifInterface 平台限制 | 接受                       |
| 4 | JPEG 体积膨胀        | 比 HEIC 大 30–50%    | 接受                       |
| 5 | 进程被杀上传即停（P0）     | 回前台恢复              | 接受；P1 补齐                 |
| 6 | 部分访问瞬间残缺         | 保留引用 + 补授权         | 接受                       |
| 7 | Play 照片权限审核      | 核心用途声明 + 降级路径      | 材料随 M6                   |
| 8 | iOS 文案与行为不一致     | 引导页「备份默认关闭」        | Android 不照抄；建议 iOS 侧另行修正 |