# DayTale iOS 上架材料

**适用版本：** V2.0（`0.1.0`，build 1）· **Bundle ID：** `top.luckysuxin.daytale`
**关联文档：** `PRD.md` §11.2 合规清单、`Account-Deletion-Plan.md`、`docs/legal/隐私政策.md`

本文件是提交 App Store 时可直接抄写的材料：商店信息、隐私标签逐项答案、审核备注、截图清单与提交前核查。凡标注「待你操作」的条目需要在 App Store Connect 或真机上完成，仓库内无法代做。

## 1. 商店信息

| 字段 | 填写内容 |
| --- | --- |
| App 名称 | DayTale |
| 副标题（≤30 字符） | 把日子，留成故事的照片日记 |
| 主分类 | 摄影与录像 |
| 次分类 | 生活 |
| 年龄分级 | 4+ |
| 版权 | © 2026 DayTale |
| 隐私政策 URL | `https://daytale.luckysuxin.top/privacy` |
| 用户协议 URL | `https://daytale.luckysuxin.top/terms`（填入 App Store Connect 的自定义 EULA 字段，或直接指向该页） |
| 支持 URL | `https://daytale.luckysuxin.top`（见 §6 待办：建议补一个专门的 `/support` 页） |
| 支持邮箱 | support@luckysuxin.top |

推广文本（≤170 字符）：

> 一本只属于你的照片日记。按瞬间整理照片，用时间线读回一年。没有公开主页，没有算法推荐，照片只有你自己看得到。

描述：

> DayTale 把散落的照片整理成一条可以重读的时间线。
>
> 相册是一条时间线，瞬间是一件真正发生过的事——一次旅行、一个下午、一顿饭。你决定哪些照片属于哪个瞬间，DayTale 不复用算法替你聚类，也不把你的照片变成信息流。
>
> · 相册 → 瞬间 → 照片，三层结构，按事件而不是按月份回忆
> · 导入 iPhone 照片时自动转成通用格式，保留拍摄时间、设备与位置
> · 全屏查看器支持缩放、左右翻页与分享、保存原图
> · 两种浏览方式：宫格与横向时间线
> · 删除先进回收站，7 天内可恢复
>
> 照片默认只有你自己能看到：存储为非公开状态，每次访问都经过签名校验。App 不接入第三方统计、广告或行为分析 SDK。
>
> DayTale 与网页版共用同一个账号与同一份数据。

关键词（≤100 字符，逗号分隔、不重复 App 名称）：

> 相册,照片日记,时间线,回忆,私密相册,照片整理,日记,家庭相册,旅行记录

## 2. App 隐私标签逐项答案

填报入口：App Store Connect → App 隐私 →「数据类型」。下表与 `docs/legal/隐私政策.md` 第二章、`DayTale/PrivacyInfo.xcprivacy` 一致，改一处必须同步另两处。

| 数据类型 | 是否收集 | 是否关联到用户身份 | 是否用于追踪 | 用途 |
| --- | --- | --- | --- | --- |
| 联系信息 → 电子邮件地址 | 是 | 是 | 否 | App 功能（注册、登录、安全邮件） |
| 用户内容 → 照片或视频 | 是 | 是 | 否 | App 功能（存储与展示你的记录） |
| 用户内容 → 其他用户内容 | 是 | 是 | 否 | App 功能（相册 / 瞬间的标题、描述、事件日期） |
| 标识符 → 用户 ID | 是 | 是 | 否 | App 功能（账号标识、容量统计） |
| 诊断 → 其他诊断数据 | 是 | 是 | 否 | App 功能（请求时间、接口路径、错误码、请求标识，用于排障） |

未收集（全部选「否」）：位置、粗略位置、通讯录、健康与健身、财务信息、浏览历史、搜索历史、购买记录、使用数据、敏感信息、音频数据、设备 ID、广告数据、崩溃数据（未接入崩溃采集 SDK）。

三条口径必须写清楚，避免标签与实现不一致：

1. **位置**：App 不请求定位权限，也不读取设备定位。照片 EXIF 中的 GPS 属于「照片」这一内容本身，随照片一起保存，不单独作为位置数据申报；隐私政策第二章已有同样表述。
2. **追踪**：无 ATT 弹窗、无 IDFA、无跨 App 追踪、无广告或分析 SDK，所有条目「用于追踪」均为否。
3. **诊断**：只有服务端运行日志（不含照片内容），用于故障排查，随账号存在，属于「关联到身份」。

## 3. 审核备注（Review Notes）

提交时粘贴英文版；中文版留档，便于后续申诉。

```text
DayTale is a private photo journal. An album is a timeline, a moment is one
event inside it, and photos belong to a moment. Everything a user uploads is
visible only to that user's own account: there is no public profile, no feed,
no sharing link, and no way for one user to see another user's content. There
is no user-to-user messaging or social feature of any kind.

Demo account (please use this one, it already contains sample content):
  email: appreview@luckysuxin.top
  password: <填写提交前设置的密码>

How to see the main flow: sign in with the account above → the Featured screen
shows the album → tap the album to see its timeline of moments → tap a moment
to open the photo grid → tap a photo for the full-screen viewer (pinch to zoom,
swipe between photos, share or save the original).

Photo library access: the app reads your library in place so you can pick photos
for a moment (NSPhotoLibraryUsageDescription). Photos are never uploaded
automatically. Cloud backup is off by default and only runs for a moment the user
chooses to back up; the app makes this explicit before the first backup. Adding a
photo back to the library asks for add-only access
(NSPhotoLibraryAddUsageDescription).

Account deletion (guideline 5.1.1(v)): Settings → 注销账号 (Delete Account).
The sheet explains what will be deleted; scroll to the bottom, type 注销账号 and
enter the current password. Deletion is immediate and irreversible.

Privacy: no tracking, no advertising, no analytics SDK, no third-party SDK that
collects data. Photos are stored privately in Cloudflare R2 without a public
domain and are served only through short-lived signed URLs after an ownership
check. Privacy policy: https://daytale.luckysuxin.top/privacy

The app needs a network connection; cached albums and moments remain readable
offline. Backend: Cloudflare Worker + D1 + R2, the same API the web app uses.
```

中文留档要点：私人相册、无公开主页与分享、无用户间可见内容与聊天；相册读取权限仅用于在原地挑选照片整理成瞬间，明确告知不会自动上传，云端备份默认关闭且需用户逐个瞬间主动触发；「保存到相册」另申请 add-only；注销路径与不可逆说明；无追踪、无第三方 SDK；图片经签名 URL 访问。

## 4. 截图清单

App Store 只要求 6.9 英寸（1320×2868）一组，最多 10 张。按以下顺序准备 6 张，全部用真实数据，不出现调试信息与他人隐私。

| # | 画面 | 说明 |
| --- | --- | --- |
| 1 | 精选 / 相册 | 首屏，一张封面 + 相册名 |
| 2 | 瞬间时间线 | 一个相册的多个瞬间，体现按事件组织 |
| 3 | 瞬间宫格 | 两列自然比例，照片有疏密 |
| 4 | 查看器 | 全屏大图，底部操作条 |
| 5 | 设置 | 存储用量、缓存管理、回收站与注销入口 |
| 6 | 回收站 | 恢复与永久删除 |

采集命令（模拟器即可，不必真机）：

```bash
xcrun simctl boot "iPhone 17 Pro Max"
xcrun simctl status_bar booted override --time "9:41" \
  --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4
xcrun simctl io booted screenshot shot-1.png
```

截完恢复状态栏：`xcrun simctl status_bar booted clear`。App Store 不接受带灵动岛以外的状态栏异常、也不接受模拟器残留的调试横幅。

## 5. 提交前技术核查

已具备（本轮补齐，见提交记录）：

- `Info.plist` 增加 `ITSAppUsesNonExemptEncryption = false`：仅使用系统 HTTPS，属豁免范围，上传时不再逐次回答出口合规问题。
- Release 构建默认指向生产域名 `https://daytale.luckysuxin.top`；Debug 仍指向 `http://localhost:5173`，`DayTaleAPIBaseURL` 可覆盖。此前默认值只有 localhost，归档后装上会连不上后端。
- 登录页底部新增《用户协议》《隐私政策》入口，指向 Web 端同一份文本（`/terms`、`/privacy`，均返回 200），满足审核对账号类 App 的可达性预期。
- 图标采用设计源文件 `DayTale/DayTale.icon`（Icon Composer，玻璃质感 + 中性阴影，sRGB 底色 #141414），Xcode 26 编译时同时产出 iOS 26 分层图标与 iOS 18 扁平兼容图标；已在 iOS 26.1 模拟器主屏确认显示正常。
- `PrivacyInfo.xcprivacy` 随包分发：不追踪、不收集，声明 UserDefaults（CA92.1）与文件时间戳（C617.1）。
- App 内注销账号可用；相册读取权限与 add-only 两项用途文案齐备；备份默认关闭，首次开启前有一次性说明。

提交前仍需人工确认：

- 版本号与构建号：`MARKETING_VERSION = 0.1.0`、`CURRENT_PROJECT_VERSION = 1`，每次上传构建号必须递增。
- Release 归档在真机跑一遍：登录、导入、查看、删除、注销，确认无崩溃、无空白页。
- App Store Connect 的隐私标签与 §2 完全一致；隐私政策版本号与生效日期为当前值。
- 审核账号 `appreview@luckysuxin.top` 已创建、已设密码，且至少有一个相册、一个瞬间、若干照片。

## 6. 待你操作的外部步骤

1. 付费开发者账号（99 USD / 年），完成协议、税务与银行信息。
2. App Store Connect 新建 App：Bundle ID `top.luckysuxin.daytale`，名称 DayTale，主语言简体中文。
3. Xcode 选择 Any iOS Device → Archive → Distribute App → App Store Connect，上传后在 TestFlight 里先自测。
4. 建议补一个可公开访问的支持页（`/support`：联系方式 + 常见问题），比直接填首页更符合审核预期；未补之前用首页 + 邮箱。
5. 填写 §1–§4 的材料，选择构建，提交审核。

## 7. 常见拒审风险与对策

| 风险 | 触发点 | 对策 |
| --- | --- | --- |
| 5.1.1 隐私政策缺失或不可达 | 审核打开隐私政策 URL 失败 | URL 必须无登录可直接访问，提交前用未登录浏览器验一遍 |
| 5.1.1(v) 无法删除账号 | 只提供「联系客服删除」 | 已有 App 内注销，备注里写清路径 |
| 2.1 崩溃或空白 | 审核账号无数据、Release 连错后端 | 预置数据、确认 Release 指向生产域名 |
| 2.3 截图与 App 不符 | 截图含未实现功能或旧版界面 | 只用当前构建截图，不添加文案贴纸以外的虚构界面 |
| 4.2 功能过于简单 | 只有一个列表 | 强调导入、查看器、回收站、双端同步的完整闭环 |
| 隐私标签与实际不符 | 接了统计 SDK 却申报「不收集」 | 目前无任何第三方 SDK；新增依赖前先回到 §2 复核 |
