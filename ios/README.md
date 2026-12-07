# DayTale iOS

V2.0 原生客户端（SwiftUI，最低 iOS 18）。产品与契约基线见
`docs/prd/V2.0-iOS/PRD.md`；后端、数据库与对象存储完全复用 V1.0。

## 架构修订（2026-12-07，待实施）

PRD 已升到 Rev.2，改为「本地图库优先，云为可选备份」：

- 图库改用 PhotoKit（默认请求完全访问），瞬间只存照片引用，不复制、不转码。
- 创建瞬间不产生网络请求；转码与上传推迟到用户主动备份时。
- 拒绝相册权限时降级为 PHPicker 导入副本模式。

下文的「导入 / 上传队列 / 后台补传」描述的是**当前代码状态**，将在 M1 重构中替换。

## 当前进度（M1 + M2 + M3）

已实现：

- 邮箱验证码登录 / 密码登录 / Keychain 会话恢复（Better Auth Bearer）。
- 精选、相册列表与创建、相册时间线、瞬间照片网格。
- 全屏查看器：左右翻页、双指 / 双击缩放、下拉关闭、相邻预载。
- 二级图片缓存：`accountId + assetPath` 为键，签名参数不参与，登出即清空。
- 设置页：云端存储用量、缩略图 / 原图分开的缓存占用与清理、回收站入口、退出登录。
- 导入：PHPicker（不申请相册读取权限）、HEIC → JPEG + EXIF 保真、JPEG 缩略图、
  持久化上传队列（杀进程可恢复）、草稿 / 发布、逐张进度与失败重试。
- 向已有瞬间追加照片（瞬间详情右上角菜单「添加照片」）：复用同一上传队列，结束后重新发布。
- 瞬间管理：编辑标题 / 日期 / 描述 / 封面，删除单张照片，删除整个瞬间（进回收站）。
- 相册管理：编辑名称与描述、设为 / 取消精选、删除相册（连带瞬间与照片进回收站）。
- 回收站：列表、恢复、单根永久删除、清空，保留 7 天。
- 删除照片、瞬间、相册或永久删除时同步失效本地图片缓存。
- 查看器操作：分享原图、保存到系统相册（仅添加权限）、照片信息（尺寸 / 时间 /
  设备 / 镜头 / GPS，从原图 EXIF 读取）。
- 设置页：修改密码 / 首次设置密码、仅 Wi-Fi 上传开关（队列在蜂窝网络下暂停，
  回到 Wi-Fi 自动继续）。
- 离线快照：精选、相册列表、每个相册的瞬间列表最近一次成功结果落盘，断网时
  回退展示并标注同步时间；退出登录清空。
- 后台上传：`URLSession` 后台会话承载 PUT，App 被切后台仍能续传。
- 首登强制设置密码：验证码注册的账号没有密码时弹不可跳过的设置页，未设密码
  之前退出登录与注销入口都不可用。
- 注销账号：设置页入口 → 删除范围说明（滚到底才可继续）→ 输入「注销账号」
  与当前密码 → 成功后清空本机上传队列、缓存、离线快照与 Keychain，回到登录页。
- 签名 URL 过期重签：`AccessURLStore` 按 `assetId + 规格` 缓存签名地址，整页一次
  `POST /api/assets/access-urls` 预热，单张加载失败时重签一次再重试。
- 瞬间两种布局：宫格（两列自然比例 masonry）与时间线（横向胶片条，中心帧满尺寸、
  邻帧缩放、按帧对齐），右上角菜单当次切换，默认值读 `/api/settings`。
- 精选页「插入瞬间」动效（对齐 Web Animation-PRD §12）：查看 / 添加为圆角矩形按钮；
  点添加后按钮经 `matchedGeometryEffect` 飞入胶片带，虚线插入槽在锚点瞬间后展开并
  自动居中（横版封面占满宽度时也能看到），槽内图片占位 + 加号磁贴 + 竖排「在此添加
  瞬间」，整槽可点进入导入；点框外反向收回，时序与 Web 一致（`InsertMotion`）。
- 缓存分级预算：缩略图 200 MB、原图 300 MB、合计 500 MB，按文件修改时间做 LRU；
  单张原图超过 25 MB 不入缓存，「保存到相册」不写缓存。
- 预加载收敛：蜂窝网络或低电量模式下跳过相邻原图预载。
- 触感反馈：保存到相册、删除、导入结果、回收站恢复 / 永久删除、切换布局；精选页
  拨动胶片带切换瞬间与点击添加按钮各一次 `.selection`（最轻一档），快速拨动按
  100ms 节流。
- 隐私清单 `DayTale/PrivacyInfo.xcprivacy`：不追踪、不收集，声明 UserDefaults 与
  文件时间戳两项 required-reason API。
- 单元测试 target `DayTaleTests`（XCTest）：缓存分级淘汰与签名缓存行为，共 8 条。

- 上架准备：App 图标（`DayTale.icon`，Icon Composer）、登录页《用户协议》《隐私政策》入口、Release 构建
  默认指向生产域名、`ITSAppUsesNonExemptEncryption = false`；隐私标签、审核备注与
  截图清单见 `docs/prd/V2.0-iOS/App-Store-Submission.md`。

未实现：真机矩阵与 TestFlight 分发（需要付费开发者账号与真机）；Web 端 HEIC → JPEG
已随 `2272ff5` 完成（PRD §4.5）。

## 测试

```bash
cd ios
xcodebuild test -project DayTale.xcodeproj -scheme DayTale \
  -destination 'platform=iOS Simulator,name=iPhone 17 Pro'
```

## 运行

1. 确认已安装 iOS 模拟器运行时（Xcode → Settings → Components）。本机现有
   iPhone 17 Pro / iOS 26.1，下面的命令都按它执行。
2. 启动后端：仓库根目录 `pnpm dev`（默认 `http://localhost:5173`）。
3. 打开 `ios/DayTale.xcodeproj`，选择模拟器运行。

真机调试时把服务器地址改成 Mac 的局域网地址：在 `Info.plist` 增加
`DayTaleAPIBaseURL` 键（如 `http://192.168.1.10:5173`），并确保
`pnpm dev -- --host` 监听局域网。

## 命令行编译检查
没有模拟器时，用 SDK 直接做类型检查 / 整模块编译：

```bash
cd ios
SDK=$(xcrun --sdk iphonesimulator --show-sdk-path)
xcrun --sdk iphonesimulator swiftc -typecheck -sdk "$SDK" \
  -target arm64-apple-ios18.0-simulator $(find DayTale -name '*.swift')
```

命令行构建**不要**加 `CODE_SIGNING_ALLOWED=NO`。未签名的 App 没有
`application-identifier` / `keychain-access-groups`，`SecItemAdd` 会以
`errSecMissingEntitlement (-34018)` 静默失败，表现为"每次重启都掉登录态"。
这两条 entitlement 由 `DayTale.entitlements` 提供，ad-hoc 签名即可生效。

## 转换保真回归

HEIC → JPEG 的 EXIF 保真是导入链路的硬约束（PRD §4.3），用固定夹具跑：

```bash
ios/Tests/ImportNormalization/run.sh
```

脚本生成一张含 GPS、Orientation 6、Display P3、`DateTimeOriginal` 的 HEIC，
转换后逐字段断言并打印 `ALL PASS`。只依赖 macOS 自带的 ImageIO 与 `sips`，
不需要模拟器。

## 结构

```text
DayTale/
  App/            应用入口、根视图、AppModel（认证与依赖容器）
  Core/Networking APIClient、错误码映射、信封解码
  Core/Auth       Better Auth 调用、Keychain
  Core/Images     图片缓存与异步图片视图
  Core/Models     与 shared/types.ts 对齐的 DTO
  Design          设计令牌与通用组件
  Features/       登录、精选、相册、时间线、瞬间、查看器、设置
```

后端契约以 `docs/prd/V1.0/Technical-Spec.md` §10 为准，Swift DTO 不做
二次定义，字段名原样解码。
