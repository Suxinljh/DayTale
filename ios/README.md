# DayTale iOS

V2.0 原生客户端（SwiftUI，最低 iOS 18）。产品与契约基线见
`docs/prd/V2.0-iOS/PRD.md`；后端、数据库与对象存储完全复用 V1.0。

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

未实现：无（M1–M3 与 P1 已完成，等待上架材料）。

## 运行

1. 安装 iOS 平台运行时：Xcode → Settings → Components → 下载 iOS 模拟器。
   本机当前只有 iOS 26.1 SDK，没有模拟器运行时，`xcodebuild` 无法选择
   destination，但命令行编译（见下）可用。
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
