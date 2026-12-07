# DayTale iOS

V2.0 Rev.2 原生客户端（SwiftUI，最低 iOS 18）。产品与契约基线见
`docs/prd/V2.0-iOS/PRD.md`；后端、数据库与对象存储完全复用 V1.0。

## 核心模型：本地图库优先，云是可选备份

手机是照片的家，App 只是组织方式：

- **创建瞬间不产生网络请求。** 图库用 PhotoKit 读取，瞬间只记录
  `PHAsset.localIdentifier`，不复制字节、不转码、不生成缩略图。
- **转码与上传只发生在备份时。** 用户点「备份」，那一个瞬间的照片才离开手机。
  没备份的瞬间只在当前设备可见，网页端看不到——这是设计。
- **云端 moment 在首次备份时才创建**，之前是纯本地记录（`remoteMomentId == nil`）。
- **拒绝相册权限也能用**：降级为 PHPicker 选择，选中项复制到
  `Application Support/DayTaleLibrary/` 作为应用内资产。

对应 PRD §3–§5，实施顺序见 `docs/prd/V2.0-iOS/2026-12-07-DayTale Rev2 实施计划.md`。

## 已实现（Rev.2）

**图库与权限**
- `PhotoLibrary`：四态授权（未决定 / 完全 / 有限 / 拒绝）、`PHFetchResult` 浏览、
  变更观察、有限访问补授权入口。
- `LibraryPickerView`：自建四列网格，带选中序号、上限 30 张、iCloud 提示。
- `PermissionGuideView` / `PermissionDeniedView`：先说明用途再请求；拒绝后引导到系统设置。
- 两个用途字符串：`NSPhotoLibraryUsageDescription`（读取，明确写「不会被自动上传」）与
  `NSPhotoLibraryAddUsageDescription`（保存回相册）。

**本地瞬间**
- `MomentRecord` / `PhotoRef`（SwiftData）：本地真相，`refId` 独立于资产标识，
  同一张照片可出现在多个瞬间。
- `MomentStore`：创建、追加、编辑、移除引用、删除；`backupSummary()` 供设置页统计。
- `TimelineEntry.merge`：按服务端同一个 `(eventDate, sortOrder, createdAt, id)`
  四元组归并本地与云端瞬间；已备份瞬间的本地双胞胎替代云端行，避免重复。
- `LocalMomentView` / `LocalPhotoViewer`：网格、全屏翻页缩放、从瞬间移除（不动系统相册）、
  照片被删后显示「不可访问」占位而不是静默消失。

**备份**
- `BackupCoordinator`：首次备份建云端草稿 → 批量上传意图 → 直传 R2 → complete →
  全部（或部分）完成后 publish。已完成的照片重试时跳过，不产生重复资产。
- 原图经 `AssetImageProvider` 读取，iCloud 优化存储的下载代价只在这里付出一次。
- 串行上传：48MP 原图下内存平稳；并发是后续优化，不是正确性要求。
- `BackupNudge`：首次建瞬间后提示，之后要累计 30 张待备份且间隔 14 天，
  全局最多 3 次，可永久静默——审核与体验的双重下限。

**跨端一致性**
- 精选胶片条按服务端同一个四元组合并本地与云端瞬间，刚建的瞬间立刻出现在首页并标「仅本机」。
- `DriftAuditor` 逐个核对已备份瞬间是否还在云端：404 才算删除，离线与 5xx 不下结论；
  删除的在相册里提示，由用户选择「保留在这里」或「移除本机副本」。

**自动备份**
- 默认开启、仅 Wi-Fi。启动 / 登录 / 任一本机写入 / 网络恢复 / 进入精选页都会泵一次。
- 串行逐瞬间，失败后 5 分钟退避，手动「立即备份」可越过退避。
- 精选页右上角状态徽标：上传中是填充圆环，等待中是呼吸的云，完成后是静态对勾；
  点开是进度、待传张数、上次成功时间与两个开关。关闭自动备份后，三次提醒才开始生效。

**保留自 V1.0 的能力**
- 邮箱验证码 / 密码登录、Keychain 会话、强制设置密码、注销账号。
- 精选 / 相册 / 时间线 / 瞬间 / 查看器 / 回收站 / 设置全套页面与动效。
- 云端图片二级缓存（`accountId + assetPath`，签名参数不参与）、500 MB 分级预算、
  蜂窝与低电量下收敛预加载、签名过期重签。
- 离线快照（精选 / 相册 / 时间线）、后台上传会话、仅 Wi-Fi 开关、触感反馈。

## 尚未完成

如实列出，避免把计划当现状：

- **备份没有后台续传。** 没有注册 `BGProcessingTask`：App 被挂起时上传会停，
  回到前台自动继续。大相册首次备份需要保持 App 在前台。
- **旧导入队列仍保留。** `ImportCoordinator` 只用于把升级前未完成的上传跑完，
  新流程不再使用它。
- 真机矩阵与 TestFlight 分发（需要付费开发者账号与真机）。

## 测试

```bash
cd ios
xcodebuild test -project DayTale.xcodeproj -scheme DayTale \
  -destination 'platform=iOS Simulator,name=iPhone 17 Pro Max'
```

现有用例覆盖：缓存分级淘汰、签名缓存行为、资产来源路由（`AssetSourceTests`）、
本地瞬间创建 / 追加 / 归并（`MomentStoreTests`）。

## 运行

1. 确认已安装 iOS 模拟器运行时（Xcode → Settings → Components）。
2. 启动后端：仓库根目录 `pnpm dev`（默认 `http://localhost:5173`）。
3. 打开 `ios/DayTale.xcodeproj`，选择模拟器运行。

真机调试时把服务器地址改成 Mac 的局域网地址：在 `Info.plist` 增加
`DayTaleAPIBaseURL` 键（如 `http://192.168.1.10:5173`），并确保
`pnpm dev -- --host` 监听局域网。

## 命令行编译检查

```bash
cd ios
SDK=$(xcrun --sdk iphonesimulator --show-sdk-path)
xcrun --sdk iphonesimulator swiftc -typecheck -sdk "$SDK" \
  -target arm64-apple-ios18.0-simulator $(find DayTale -name '*.swift')
```

命令行构建**不要**加 `CODE_SIGNING_ALLOWED=NO`。未签名的 App 没有
`application-identifier` / `keychain-access-groups`，`SecItemAdd` 会以
`errSecMissingEntitlement (-34018)` 静默失败，表现为「每次重启都掉登录态」。

## 转换保真回归

HEIC → JPEG 的 EXIF 保真是备份链路的硬约束（PRD §5.4），用固定夹具跑：

```bash
ios/Tests/ImportNormalization/run.sh
```

脚本生成一张含 GPS、Orientation 6、Display P3、`DateTimeOriginal` 的 HEIC，
转换后逐字段断言并打印 `ALL PASS`。只依赖 macOS 自带的 ImageIO 与 `sips`。

## 结构

```text
DayTale/
  App/            应用入口、根视图、AppModel（认证与依赖容器）
  Core/Networking APIClient、错误码映射、信封解码
  Core/Auth       Better Auth 调用、Keychain
  Core/Images     AssetSource / AssetImageProvider / 云端缓存与异步图片视图
  Core/Library    PhotoLibrary（PhotoKit）、MomentRecord / PhotoRef、MomentStore
  Core/Backup     BackupCoordinator、BackupNudge
  Core/Import     备份用的转码与暂存，以及升级前的旧上传队列
  Core/Models     与 shared/types.ts 对齐的 DTO
  Design          设计令牌与通用组件
  Features/       登录、精选、相册、时间线、瞬间、图库、查看器、设置
```

后端契约以 `docs/prd/V1.0/Technical-Spec.md` §10 为准，Swift DTO 不做
二次定义，字段名原样解码。
