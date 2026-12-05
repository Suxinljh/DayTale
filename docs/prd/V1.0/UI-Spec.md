# DayTale V1.0 — UI Specification

> 产品：DayTale  
> 文档：UI-Spec  
> 版本：1.0  
> 对应 PRD：DayTale V1.0 PRD  
> 状态：Implementation baseline

## 1. 文档目的

本文定义 DayTale V1.0 的页面结构、交互规则、组件职责、响应式行为和界面状态，供 UI 设计与前端开发共同使用。本文不替代 PRD；如产品范围冲突，以 V1.0 PRD 中明确的范围为准。

## 2. 产品体验原则

1. **Photo first**：照片是主要内容，界面不应与照片争夺注意力。
2. **Timeline as narrative**：时间线负责组织事件，而不是展示所有照片缩略图。
3. **Editorial, not admin dashboard**：采用编辑式摄影作品集体验，避免做成传统网盘后台。
4. **Low-friction capture**：创建 Moment 和添加照片的步骤清晰、可恢复。
5. **Responsive by default**：桌面和移动端均为正式使用场景。
6. **Predictable editing**：创建、编辑、删除、上传均有明确状态和结果反馈。

## 3. 术语与 UI 文案

| 产品概念 | 英文术语 | 中文解释 | UI 使用建议 |
|---|---|---|---|
| 品牌 | DayTale | 品牌名，不翻译 | Logo 始终使用 DayTale |
| 精选展览 | Featured | 用户选定的主推相册入口 | 一级导航 |
| 我的相册 | Albums | 用户拥有的全部相册 | 一级导航 |
| 相册 | Album | 一条独立时间线的容器 | 主要内容实体 |
| 时刻 | Moment | 时间线上的一次事件 | 主要内容实体 |
| 照片 | Photo / Asset | Moment 关联的图片文件 | 展示层称 Photo，数据层称 Asset |
| 相册展览 | Album Exhibition | 单个相册的时间线页面 | 页面标题仍显示相册标题 |
| 照片墙 | Photo Gallery | Moment 下的瀑布流 | 页面主体 |
| 照片查看器 | Photo Viewer | 全屏图片浏览层 | Dialog / Lightbox |

产品品牌只使用英文 **DayTale**。中文界面文案可以本地化，但不再创造独立中文品牌名。

建议品牌副标语：`Every day has a story.`

## 4. 信息架构与路由

### 4.1 一级导航

- `Featured`：登录后的默认首页。
- `Albums`：所有相册的管理入口。
- `Settings`：个人资料与账号设置。

创建相册、创建 Moment、照片上传等操作属于上下文操作，不增加一级导航。

### 4.2 页面路由

| 页面 | 路由 | 页面类型 | 优先级 |
|---|---|---|---|
| 登录 | `/login` | 独立认证页 | P0 |
| 注册 | `/register` | 独立认证页 | P0 |
| 精选展览 | `/` | 主应用页 | P0 |
| 我的相册 | `/albums` | 主应用页 | P0 |
| 创建相册 | `/albums/new` | 页面或 Dialog | P0 |
| 相册展览 | `/albums/:albumId` | 主要展示页 | P0 |
| 相册设置 | `/albums/:albumId/settings` | 页面或 Dialog | P0 |
| 创建 Moment | `/albums/:albumId/moments/new` | 创建流程页 | P0 |
| Moment 详情 | `/albums/:albumId/moments/:momentId` | 照片墙页面 | P0 |
| 编辑 Moment | `/albums/:albumId/moments/:momentId/edit` | 编辑页或 Dialog | P0 |
| 用户设置 | `/settings` | 主应用页 | P0 |

照片查看器使用全屏 Modal / Dialog，不强制独立路由。关闭查看器后必须恢复进入前的照片滚动位置。

### 4.3 路由保护

- 未登录访问受保护路由：跳转 `/login`，登录成功后返回原目标页面。
- 已登录访问 `/login` 或 `/register`：跳转 `/`。
- 请求的 Album / Moment 不存在、已删除或不属于当前用户：展示统一的 Not Found / Access Denied 页面，不泄露资源是否属于其他账号。
- 所有业务数据访问都由后端再次授权，前端路由保护不构成安全边界。

## 5. 全局布局

### 5.1 桌面端

建议宽屏采用左侧导航 + 主内容区：

- 左侧导航：品牌、Featured、Albums、Settings、用户入口。
- 主内容区：页面标题、主要内容与上下文操作。
- 相册展览和照片墙允许使用更宽的内容最大宽度。
- 照片查看器使用全屏遮罩。

避免把侧栏做成复杂的文件树。V1.0 只有三个一级入口。

### 5.2 移动端

- 使用紧凑顶部栏或底部导航，避免桌面侧栏压缩内容宽度。
- 导航始终可预测；当前页面有清晰选中状态。
- 新建、上传等主要操作放在易触达的位置。
- 横向时间线必须支持手势滑动。
- 照片墙按屏幕宽度减少列数。
- Modal 在小屏幕上可以转为全屏 Sheet / 页面。

### 5.3 响应式断点

沿用 Tailwind 默认断点作为实现基准，不额外发明断点体系：

| 断点 | 参考宽度 | 布局要求 |
|---|---:|---|
| Mobile | `< 640px` | 单列或双列照片墙；移动导航；全屏编辑层 |
| Small tablet | `640–767px` | 2 列照片墙；紧凑内容留白 |
| Tablet | `768–1023px` | 可显示侧栏或折叠导航；2–3 列照片墙 |
| Desktop | `1024–1279px` | 完整导航；3 列左右照片墙，按内容调整 |
| Wide desktop | `>= 1280px` | 限制内容最大宽度，避免文本行过长 |

照片墙列数应由实际可用宽度决定，不应只依赖设备 UA。

## 6. 全局组件规范

### 6.1 AppShell

职责：承载导航、主内容区域和全局用户入口。

状态：
- 正常显示。
- 导航收起（桌面可选）。
- 移动导航展开。
- 用户菜单展开。

### 6.2 PageHeader

标准结构：标题、可选描述、主要操作、次要操作。标题层级在不同页面保持一致。

### 6.3 AlbumCard

展示：封面、标题、Moment 数量、Photo 数量、更新时间、精选标识（如有）。

交互：
- 点击主卡片进入 Album。
- 更多菜单提供 Edit、Set as Featured、Delete。
- 更多菜单点击不能意外触发卡片导航。
- 封面图加载失败显示一致的占位图。

### 6.4 MomentCard

展示：事件日期、封面、标题、简短描述、照片数量。

交互：
- 点击进入 Moment Gallery。
- 编辑和删除放在清晰的上下文菜单中。
- 卡片不可仅依赖 hover 才显示关键操作；触屏设备必须可访问。

### 6.5 PhotoMasonry

- 使用照片自然宽高比。
- 缩略图优先，原图按需加载。
- 不强制统一裁切。
- 图片加载失败显示可识别的占位状态。
- 图片点击打开 Photo Viewer。
- 照片列表需分页或分批追加，不一次加载整本相册的全部高清图。

### 6.6 PhotoViewer

展示：高清图片、前后切换、关闭、下载、删除、拍摄时间（存在时）。

键盘：
- `ArrowLeft`：上一张。
- `ArrowRight`：下一张。
- `Escape`：关闭。

移动端：支持横向滑动；滑动和图片缩放手势需要避免冲突。

### 6.7 ConfirmDialog

用于删除 Album、Moment、Photo。必须说明删除对象及其连带影响。危险操作使用明确的动词，例如 `Delete album`，不使用模糊的 `OK`。

### 6.8 UploadQueue / UploadItem

每张照片独立显示：预览、文件名、文件大小、上传进度、状态、重试或移除操作。

状态：`Queued`、`Uploading`、`Uploaded`、`Failed`、`Cancelled`。

批量上传中允许部分成功。一个文件失败不能使其他已完成文件回滚。

## 7. 页面规格

## 7.1 Featured（`/`）

**目标**：用户登录后第一时间看到自己最重要的相册，并快速进入回忆。

页面区域：

1. App Header。
2. Featured Album 主视觉。
3. Album 标题、描述与统计。
4. `Open Album` 主操作。
5. Other Albums 相册卡片区。
6. `Create Album` 入口。

精选规则：
- 用户显式设置的精选相册优先。
- 未设置时，展示最近更新的有效相册。
- 用户没有有效相册时展示首次使用空状态。
- 精选相册删除后，后端清空旧引用并按最近更新时间选择下一本有效相册。

空状态文案建议：
- 标题：`Your memories deserve a place.`
- 描述：`Create your first album and start collecting your moments.`
- CTA：`Create your first album`

验收：刷新后仍显示同一本精选相册；切换精选后即时更新；无相册时不显示空白页面。

## 7.2 Albums（`/albums`）

顶部：
- 标题 `My Albums`。
- Album Count、Moment Count、Photo Count。
- `Create Album`。

主体：
- 相册网格卡片。
- 默认按 `updated_at DESC` 排序。
- V1.0 不提供标签筛选、复杂搜索或多维筛选。

统计口径：仅统计当前用户未删除的有效数据。Moment Count 仅统计已发布 Moment；Photo Count 仅统计 `ready` 且未删除的 Asset。

空状态：说明如何创建第一本相册，并提供 CTA。

## 7.3 Create / Edit Album

字段：

| 字段 | 必填 | 规则 |
|---|---|---|
| Title | 是 | 去除首尾空格；限制最大长度；不可为空 |
| Description | 否 | 支持普通文本；限制最大长度 |
| Cover | 否 | 从已有照片选择；也可先不设置 |

交互：
- 创建成功后进入新 Album Exhibition。
- 编辑成功后更新卡片和展览页。
- 新建 Album 不自动覆盖现有 Featured Album。
- 如用户没有精选相册，首次创建成功后可将其设为默认精选。
- 相册封面未设置时显示品牌占位图，不使用无关图片。

## 7.4 Album Exhibition（`/albums/:albumId`）

这是产品的核心页面。

区域 A：Album Header
- Cover、Title、Description。
- Moment Count、Photo Count。
- Edit Album、More Actions。

区域 B：横向 Timeline
- Moment 按 `event_date ASC` 排列；相同日期按 `created_at ASC`，必要时以 `id` 稳定排序。
- 节点卡片展示日期、封面、标题、简短描述和照片数。
- 鼠标滚轮可转换为横向滚动；也支持触控板、拖动（如实现）和移动触摸滑动。
- 提供可发现的滚动提示；不能要求用户猜测页面可横向滚动。
- `Latest` / `Go to latest` 定位到最晚的 Moment。
- 新建 Moment 按钮始终可发现。

空状态：
- 文案：`Your story starts here.`
- CTA：`Create your first moment`

重要规则：
- 不在横向时间线上平铺每张照片。
- Moment 封面优先使用显式设置的 `cover_asset_id`；为空时使用该 Moment 第一张 ready Asset。
- 删除或失效封面后，重新选择默认封面或显示占位图。

## 7.5 Create Moment（`/albums/:albumId/moments/new`）

创建采用分步但连续的表单体验。建议顺序：

1. 输入 Title。
2. 选择 Event Date。
3. 输入 Description（可选）。
4. 选择多张照片。
5. 显示文件列表、预览及上传状态。
6. 用户提交后先创建服务端 Draft Moment，再上传照片。
7. 至少一张原图上传并校验成功后，允许发布 Moment。
8. 发布后进入 Moment Gallery 或返回 Album Exhibition；建议默认进入 Moment Gallery，并提供返回时间线操作。

字段规则：
- Title 必填。
- Event Date 必填，使用用户本地日期选择器，提交为 `YYYY-MM-DD`。
- Description 可选。
- 至少一张照片必须达到 `ready` 状态才能发布。
- 封面可由用户选择；未选择时使用第一张 ready Asset。

上传与草稿：
- 上传中的 Moment 是 Draft，不显示在公开的时间线列表中。
- 单张上传失败允许单独重试或移除。
- 部分照片成功时，保留成功照片；用户可以发布并稍后继续添加，也可以先重试失败项。
- 如果用户离开页面，Draft 记录应保留；返回创建入口时可恢复未完成 Draft。
- 尚未上传的本地 File 对象不保证跨浏览器会话保留；重新打开页面后，失败文件需要用户重新选择。

错误提示：
- 无照片：`Add at least one photo to publish this moment.`
- 文件不支持：说明具体文件及原因。
- 网络失败：保留失败项并提供 Retry。
- 发布失败：保留 Draft，不清空表单或已上传文件。

## 7.6 Moment Gallery（`/albums/:albumId/moments/:momentId`）

顶部：
- 返回 Album。
- Event Date。
- Title。
- Description。
- Photo Count。
- Edit Moment。
- Add Photos。

主体：
- 布局切换：照片区右上角两个文字按钮 `宫格` / `时间线`，选中态为高亮文字。进入页面时的初始布局取自 `Settings › Preferences › 照片布局`；页面内的切换只对本次浏览生效，不写回默认值。
  - 宫格：Masonry 瀑布流，靠近底部时追加加载。
  - 时间线：横向胶片条，与 Album Exhibition 的瞬间胶片条同一套视觉——居中帧完整尺寸，两侧按距离指数缩放并淡出，逐帧吸附；鼠标拖动、移动端滑动、方向键均可切换，靠近末尾时自动加载下一页；条下方显示当前帧的文件名、体积与 `当前 / 总数`。
- 显示 ready Asset。
- 缩略图优先。
- 支持追加加载。
- 点击任意照片打开 Photo Viewer。

没有照片（异常状态）：显示提示和 `Add Photos`；若 Moment 为 Draft，则显示 Draft 编辑入口，不将其当作正常发布 Moment。

## 7.7 Photo Viewer

显示当前图片及控制项：
- Close。
- Previous / Next。
- Download Original。
- Delete Photo。
- Taken At（如果有）。

交互要求：
- 切换照片时保持查看器打开。
- 切换到第一张/最后一张时禁用对应方向操作或按既定循环策略统一处理；V1.0 默认不循环。
- 删除当前照片后，跳转到相邻照片；如果没有剩余照片则关闭查看器并刷新 Gallery。
- 下载操作使用后端签发的短时原图地址。

## 7.8 Edit Moment

字段与创建一致：Title、Event Date、Description、Cover。

添加照片和删除照片在 Gallery 中完成，也可以在编辑页提供快捷入口，但不要重复实现两套不同规则。

保存成功后：
- Moment 卡片更新。
- Timeline 重新排序（如日期发生变化）。
- Album 更新时间和统计更新。

## 7.9 Settings（`/settings`）

左侧为分节导航（桌面端为玻璃面板列，`lg` 以下为一行可换行的文字链接），**一次只显示一个分节的内容**：点击某一项即替换右侧面板，不做锚点滚动；切换后回到页面顶部，新面板淡入。

分节与内容：

- Profile：昵称、登录邮箱。
- Preferences：Featured Album 设置入口；照片布局默认值（`宫格` / `时间线`），对全部瞬间生效；两项都只显示当前值，其余选项收在菜单里。
- Storage：照片数、已用空间、上传中、相册数、回收站（可进入管理）。
- Image Cache：本机缓存占用、缩略图/原图分布、设备配额、持久存储、清理缓存。
- Security：密码状态与修改/设置入口。
- Account：版本、退出登录。

暂不展示共享、成员、评论、点赞等未实现功能。

## 8. 统一界面状态

所有数据页面至少覆盖以下状态：

| 状态 | 行为 |
|---|---|
| Initial Loading | 使用与内容结构匹配的 Skeleton |
| Empty | 说明当前没有内容，并给出下一步 CTA |
| Error | 显示可读错误和 Retry |
| Not Found | 展示不存在或不可访问的统一页面 |
| Saving | 禁止重复提交，显示保存状态 |
| Success | 操作成功后更新对应数据 |
| Partial Success | 明确展示成功和失败的项目 |
| Offline / Network Error | 不丢失当前表单状态；上传失败项可重试 |

禁止用空白页面或无限 Spinner 代替错误状态。

## 9. 交互与内容规则

### 9.1 日期

- `event_date` 是 Moment 的排序依据，采用日期，不隐式加入时区换算。
- UI 以用户本地格式展示日期。
- `taken_at` 是可选的照片拍摄时间，不替代 `event_date`。
- 时间线日期应使用一致格式，例如 `Oct 18, 2025` 或 `2025.10.18`，具体由视觉设计统一。

### 9.2 描述文本

- V1.0 使用纯文本，不支持富文本编辑器。
- 展示时保留合理换行。
- 不把用户输入内容直接作为 HTML 注入。

### 9.3 删除

- 删除操作必须明确指出对象。
- Album 删除必须告知会删除其下 Moments 和 Photos。
- Moment 删除必须告知会删除其下 Photos。
- Photo 删除只删除单张照片。
- 删除操作完成后刷新相关统计与封面。

### 9.4 上传

- 允许同批次部分成功。
- 进度以单文件为单位显示；批次可以显示总体进度。
- 网络失败不得将已完成文件标为失败。
- 不允许在用户未确认时清空上传队列。

## 10. 无障碍与可用性

- 所有按钮和交互元素有可访问名称。
- 图片使用合理的 alt 文本；装饰图片使用空 alt。
- 颜色不是唯一状态区分方式，同时使用文字或图标。
- 键盘可以访问导航、菜单、Dialog 和照片查看器。
- Dialog 打开时管理焦点，关闭后还原焦点。
- 文字与背景保持足够对比度。
- 触控目标应满足移动端可操作尺寸。

## 11. UI 验收清单

- [ ] 登录后默认进入 Featured。
- [ ] Featured 正确显示精选相册及其他相册。
- [ ] 没有相册时显示首次使用空状态。
- [ ] Albums 页面显示准确统计和卡片。
- [ ] Album Exhibition 有可发现的横向 Timeline。
- [ ] Timeline 只展示 Moment 卡片，不平铺全部照片。
- [ ] Moment 可以创建为 Draft，上传成功后发布。
- [ ] 部分上传失败时成功照片不会丢失。
- [ ] Moment Gallery 使用自然比例瀑布流。
- [ ] Photo Viewer 支持切换、关闭、下载和删除。
- [ ] 删除操作有明确二次确认。
- [ ] 所有主要页面覆盖 Loading、Empty、Error 状态。
- [ ] 桌面端和移动端交互均可用。
- [ ] 中文/英文 UI 不改变 DayTale 品牌名。

## 12. 设计交付要求

交付设计稿时，至少包含：

1. Desktop App Shell。
2. Mobile App Shell。
3. Featured 正常态与空状态。
4. Albums 正常态与空状态。
5. Create / Edit Album。
6. Album Exhibition 正常态与空状态。
7. Create Moment、上传中、部分失败、发布成功。
8. Moment Gallery。
9. Photo Viewer。
10. Settings。
11. 删除确认 Dialog。
12. Loading、Error、Not Found 等通用状态。

设计稿中的状态、字段和交互应与本文件一致，不得自行加入 V1.0 范围之外的分享、评论、点赞或协作入口。
