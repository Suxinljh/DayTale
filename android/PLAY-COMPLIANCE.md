# Play 上架合规清单（M6 草案）

这份文档只记录 DayTale Android 客户端在 Google Play 上架时需要准备的材料和
产品事实，避免提审时临时翻代码。具体表单文案以 Play Console 当前的字段为准，
政策数字（测试人数、目标 API 截止日期等）请在提审前再核对一次。

## 0. 公开链接

| 用途 | URL |
| --- | --- |
| 用户协议 | https://daytale.luckysuxin.top/terms |
| 隐私政策 | https://daytale.luckysuxin.top/privacy |
| 账号删除说明（Play 的 Data deletion 入口） | https://daytale.luckysuxin.top/account-deletion |
| 支持邮箱 | support@luckysuxin.top |

隐私政策生效日期 2026-12-05，第六、七节写明了保留期限与注销后的处理方式。

## 1. 应用事实

| 项目 | 值 |
| --- | --- |
| 包名 | `top.luckysuxin.daytale` |
| minSdk / targetSdk | 29 / 35 |
| 账号体系 | 邮箱 + 密码（Better Auth），Bearer token |
| 后端 | 自建 Cloudflare Worker + D1 + R2，无第三方分析或广告 SDK |
| 网络 | 仅 HTTPS（debug 构建才允许明文，release 不允许） |
| 相册写入 | 仅「保存到相册」时写入 `Pictures/DayTale`，不修改或删除系统照片 |

## 2. 权限与用途

| 权限 | 声明范围 | 用途 |
| --- | --- | --- |
| `INTERNET` | 全部版本 | 登录、同步、备份 |
| `ACCESS_NETWORK_STATE` | 全部版本 | 自动备份在无网络 / 非 Wi-Fi 时暂停 |
| `READ_MEDIA_IMAGES` | Android 13+ | 应用内相册网格，创建瞬间时多选照片 |
| `READ_MEDIA_VISUAL_USER_SELECTED` | Android 14+ | 用户只授权部分照片时的「仅选中的照片」状态 |
| `READ_EXTERNAL_STORAGE` | 仅 ≤ Android 12 | 旧系统读取相册 |

**Photo and Video Permissions 声明要点**

- 核心用途：把用户选中的照片整理成按时间的「瞬间」，并在用户主动开启备份后
  上传到其自己的 DayTale 账号。
- 为什么不只用 Photo Picker：应用内需要连续浏览、按相册/时间线挑选多张照片，
  Photo Picker 每次都要重新打开，无法支撑这个流程。
- 降级路径：拒绝相册权限时，创建瞬间仍可走系统 Photo Picker；被选中的照片会
  复制一份到应用私有目录（`filesDir/DayTaleLibrary`），不会读写其他照片。
- 不会在后台扫描相册，不会上传未选中的照片。

## 3. Data safety 填写要点

| 问题 | 答案 |
| --- | --- |
| 是否收集数据 | 是 |
| 收集的数据类型 | 邮箱地址；用户创建的照片与相册/瞬间元数据（标题、日期、描述） |
| 是否共享给第三方 | 否（基础设施为 Cloudflare，属于处理方而非共享方） |
| 传输是否加密 | 是（HTTPS，R2 使用服务端签名的 PUT） |
| 用户能否请求删除 | 是，应用内「设置 → 注销账号」立即提交删除；服务端级联清理照片与记录 |
| 是否收集位置 | 否（EXIF 中的 GPS 仅在照片信息面板本地展示，不上传为独立字段） |
| 是否用于广告/跟踪 | 否，无广告 SDK、无分析 SDK |

## 4. 账号删除

- 应用内路径：设置 → 注销账号 → 输入「注销账号」+ 当前密码。
- 服务端：`POST /api/account/delete` 标记删除并交给 cron 清理 D1/R2；成功后
  客户端清除本地瞬间、引用、暂存文件并退出登录。
- 网页入口：https://daytale.luckysuxin.top/account-deletion （无需登录即可访问，
  说明应用内路径、邮件申请方式、删除范围与时限）。无法登录时可用注册邮箱发信到
  support@luckysuxin.top 申请，核验身份后 7 个工作日内完成删除或匿名化。

## 5. 提审前检查清单

- [x] 隐私政策 URL 已发布：https://daytale.luckysuxin.top/privacy
- [x] 用户协议 URL 已发布：https://daytale.luckysuxin.top/terms
- [ ] Photo and Video Permissions 表单已提交（含上面第 2 节的用途与降级说明）。
- [ ] Data safety 表单与第 3 节一致；确认没有遗漏新增依赖带来的数据收集。
- [x] 账号删除网页入口可访问：https://daytale.luckysuxin.top/account-deletion
- [ ] 内容分级问卷（无用户生成公开内容、无广告）。
- [ ] 目标 API 级别符合提审当天的 Play 要求（当前 targetSdk 35，若政策上调需先升级）。
- [ ] 封闭测试轨道按 Play Console 当时的要求完成测试人数与天数。
- [ ] Release 签名使用 `android/keystore.properties`，且 `local.properties`、
      keystore 均未入库。
- [ ] 真机矩阵走查：Android 13/14/15 各一台，覆盖相册权限「全部/部分/拒绝」三种状态。
- [ ] 备份链路回归：新建瞬间 → 自动备份 → 断网重试 → 网页删除云端副本 → 时间线漂移处理。

## 6. 审核可能追问的点

- 为什么需要 `READ_MEDIA_VISUAL_USER_SELECTED`：Android 14 的「仅选中的照片」
  是系统对话框的一部分，声明后才能正确识别部分授权状态；未选中照片不会被读取。
- 照片存在哪里：用户自己的账号下，Cloudflare R2 私有桶，只通过签名 URL 读取。
- 注销后数据多久清除：接口立即标记，cron 按队列物理删除；具体时长以服务端
  `worker/jobs/cleanup.ts` 的实现为准，答复审核时引用该行为。
