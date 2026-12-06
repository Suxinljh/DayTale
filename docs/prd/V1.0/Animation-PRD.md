# Animation PRD — DayTale 动效规范 V1.0

> 状态：待确认。确认后按 §9 实施计划执行。
> 关联文档：`UI-Spec.md`（视觉基调）、`PRD.md` §设计原则（"克制：不使用过多装饰性卡片、渐变和复杂动效"）。

## 1. 背景与原则

产品是暗色、照片优先的界面，动效必须比照片更安静。三条硬约束：

1. **克制、轻盈**：以透明度变化为主，位移不超过 8px；不做缩放弹跳、不做滑动转场、不做错峰延迟（登录页既有 `auth-reveal` 体系除外，保留）。
2. **按钮和图标不加动效**：不加 press 缩放、hover 位移、图标旋转装饰。既有 `transition-colors`（120–160ms 颜色过渡）属于状态可见性，保留。
3. **只在三类时机动**：切换（内容替换 / 层级开合）、加载（数据从无到有）、更换（状态标记变化）。

**唯一豁免**：`CoverStack` 三张封面的 hover 扇形展开按现状保留，不精简、不改动（用户明确决定）。

## 2. 技术选型

| 项 | 选择 | 依据 |
| --- | --- | --- |
| 加载指示器 | HeroUI `Spinner`（`@heroui/react` 已安装，v3.2.8） | 用户指定；替换现有手写 `animate-spin` 图标 |
| 骨架屏 | HeroUI `Skeleton`（同上） | 用户指定；替换 `src/components/ui/skeleton.tsx` 内部实现 |
| 其余动效 | 纯 CSS animation/transition + 少量 WAAPI（`element.animate()`），遵循 HeroUI Animation 指南的 data 属性 / Tailwind 工具类模式 | 官方首选方案；**不引入 framer-motion 等新依赖**（AGENTS.md：新增生产依赖需明确批准） |
| 无障碍 | Tailwind `motion-reduce:` 变体 + `@media (prefers-reduced-motion: reduce)`；WAAPI 处用 `matchMedia` 判断 | HeroUI 内置支持该媒体查询，自定义部分需自行对齐 |

性能约束（HeroUI 指南）：只动 `opacity` / `transform`；`will-change` 仅在动画期间存在（`MomentStrip` 现有的常驻 `willChange` 维持现状，不在本期范围）。

## 3. 动效令牌

统一声明在 `src/styles/index.css`，组件内禁止散落魔法数字：

```css
:root {
  --motion-fast: 140ms;   /* 菜单、徽章、小元素 */
  --motion-base: 200ms;   /* 内容淡入、图片、页面入场 */
  --motion-slow: 280ms;   /* 大图查看器打开 */
  --ease-soft: cubic-bezier(0.22, 1, 0.36, 1);
}
```

配套通用类（`@layer components`，均带 `motion-reduce` 兜底）：

| 类名 | 效果 | 时长 |
| --- | --- | --- |
| `.motion-rise` | opacity 0→1 + translateY(4px)→0 | 200ms（页面入场） |
| `.motion-rise-sm` | 同上 | 120ms（列表新增行） |
| `.motion-fade` | 仅 opacity 0→1 | 200ms |
| `.motion-fade-fast` | 仅 opacity 0→1 | 160ms（相册切换、大图遮罩、换图） |
| `.motion-fade-quick` | 仅 opacity 0→1 | 120ms（精选徽章） |
| `.motion-pop` | opacity + translateY(4px) + scale(0.98)→1 | 140ms（账号菜单） |
| `.motion-image` | opacity 0→1 + scale(0.985)→1 | 280ms（大图首张） |
| `.motion-out` | 仅 opacity 1→0，退场后由调用方卸载 | 140ms |

需要重复触发（元素已挂载）的两处——路由切换、登录模式切换——用 `src/lib/motion.ts` 的 `playRise()`（WAAPI），数值与同名列令牌保持一致。

减动效模式下：所有位移/缩放归零，统一 `animation: none`，元素直接呈现终态。

## 4. 加载规范

### 4.1 Spinner（HeroUI）

统一参数：**`color="current"`**（跟随文字色，保持全灰阶界面——默认 `accent` 是品牌紫，会把第二个彩色引入界面，禁用）；按钮内 `size="sm"`，独立区域 `size="md"`。

| 位置 | 现状 | 改法 |
| --- | --- | --- |
| `AuthPage` 提交按钮 busy（两处） | Hugeicons `Loading03` + `animate-spin` | 换成 `<Spinner size="sm" color="current" />`，文案不变 |
| `ForgotPasswordPage` 提交按钮 busy | 同上 | 同上 |
| `NewAlbumPage` 创建按钮 busy | 仅文案"创建中…" | 文案前加 `<Spinner size="sm" color="current" />` |
| `NewMomentPage` 发布按钮 busy | 仅文案"保存中…" | 同上 |
| `PasswordSection` 保存按钮 busy | 仅文案变化 | 同上 |
| `UserMenu` 退出登录 busy | 仅文案"正在退出…" | 同上 |

按钮本身不位移、不缩放；Spinner 出现/消失不做过场（busy 切换是瞬时的，加淡入反而拖沓）。

### 4.2 Skeleton（HeroUI）

改造 `src/components/ui/skeleton.tsx`：**对外 API 不变**（`Skeleton` / `PageSkeleton` 导出与各页面调用点零改动），内部换成 HeroUI `Skeleton`。

- 动画类型：全局设 `--skeleton-animation: pulse`（shimmer 扫光偏显眼，不符合"克制"）。
- 呼吸收敛：覆写 `.skeleton--pulse` 为 **2.4s** 周期、opacity 在 **0.55–0.85** 之间缓动（HeroUI 默认 `animate-pulse` 是 2s、0.5–1 跳变，偏"跳"）。
- 底色对齐现有设计：覆写 `.skeleton` 背景为 `var(--color-neutral-0)` 6% 透明度（即现 `bg-neutral-0/[0.06]`）；圆角由组件自身的 unlayered 样式决定，调用方通过内联 `--skeleton-radius` 传入（默认 0.75rem）。
- `MomentStrip` 的 pending 占位块改用同一 `Skeleton`（保持现有尺寸，圆角 24px）。
- 以上覆写按 HeroUI 文档写在全局 CSS（其组件样式 unlayered，需注意层叠顺序，参照现有 `.checkbox` 覆写先例）。

### 4.3 骨架 → 内容交叉淡化

所有 `isPending` 分支切换为真实内容时：骨架直接卸载，内容用 `.motion-fade`（200ms）入场——暗底上骨架消失不产生闪烁，**不做双层叠化**，避免布局占位复杂化。落点：`FeaturedPage`、`AlbumsPage`、`AlbumPage`、`MomentPage`、`SettingsPage` 的内容根节点。前提是骨架形状贴近真实布局（`PageSkeleton` 现有形状保留）。

### 4.4 图片加载淡入

统一用 `src/components/ui/fade-image.tsx` 的 `FadeImage`：`onLoad` 后 opacity 0→1，200ms；缓存命中（`img.complete`）在 layout effect 中直接置为不透明，不播动画也不闪。

| 位置 | 落点 |
| --- | --- |
| `PhotoMasonry` 缩略图 | `FadeImage`，占位保留 `bg-neutral-0/[0.06]`；hover 变暗保留 |
| `PhotoViewer` 原图 | 未就绪时居中显示 `<Spinner size="md" color="current" />`，`onReady`（含缓存命中路径）后淡入并撤掉 Spinner；不做缩略图垫底 |
| `CoverStack` 三张封面 | `FadeImage`，占位保留 `bg-neutral-800`；hover 扇形展开逻辑不动 |
| `MomentStrip` 封面 | `FadeImage`；滚动驱动的 scale/opacity 直写 DOM 机制不动（见 §7） |

不做 blur-up、不做缩放。

### 4.5 上传进度条

`NewMomentPage` 现有 `transition-[width]` 保留，补全为 `150ms linear`。状态文字（排队中→上传中→已上传）直接替换，不做过场。

## 5. 切换规范

| # | 位置 | 触发 | 动效 | 实现要点 |
| --- | --- | --- | --- | --- |
| S1 | 页面路由切换（`AppShell` 的 `<Outlet />` 容器） | pathname 变化 | 仅入场：`.motion-rise`（opacity + 4px，200ms）。**无退场** | `useLocation` + `useEffect` 中调用 `playRise()`（WAAPI）；**禁止 `key={pathname}` 包裹 Outlet**（会重挂载路由子树，查询重发、表单状态丢失）；减动效时跳过 |
| S2 | 精选页切换相册（`FeaturedPage`） | `active.id` 变化 | 胶片 + 标题区整体 `.motion-fade-fast` 160ms | 动画节点按 `active.id` 重新挂载，挂载即播；标题动画**只绑相册 id**，不绑滚动换卡（否则滚动逐帧闪） |
| S3 | 大图查看器打开（`PhotoViewer`） | 挂载 | 遮罩 `.motion-fade-fast` 160ms + 图片层 `.motion-image`（opacity + scale 0.985→1）280ms | 两层叠加，纯 CSS 挂载动画 |
| S4 | 大图查看器关闭 | 点击关闭 / Esc | 整体 `.motion-out` 140ms 后卸载 | 组件内 `closing` 状态：`onAnimationEnd`（`event.target === currentTarget`）后调 `onClose`；退场期间 `pointer-events-none`；Esc 与按钮走同一路径 |
| S5 | 大图上一张/下一张 | index 变化 | 内层图片框按 `asset.id` 重挂载，`.motion-fade-fast` 160ms | 外层 `.motion-image` 只在打开时播一次；换图只淡入、不位移、不左右滑动；箭头按钮不动 |
| S6 | 账号菜单展开/收起（`UserMenu`） | open 变化 | 展开 `.motion-pop` 140ms；收起 `.motion-out` 140ms 后卸载 | `phase: closed/open/closing` 三态；收起期间 `pointer-events-none`；路由变化、外点、Esc 都走 `closeMenu` |
| S7 | 登录页模式切换（`AuthPage` 密码↔验证码等） | credential/step 变化 | 字段区 `.motion-fade` 140ms | 用 effect 监听模式值触发容器动画，**不 key 重挂载表单**（避免丢输入）；打字过程不触发 |

**明确不做**：设置页分节跳转（已有原生 smooth scroll）、时间线横向滚动、锚点滚动加动画。

## 6. 更换规范

| 位置 | 动效 |
| --- | --- |
| 精选徽章出现/消失（`AlbumCard` / `AlbumPage` 设为精选后） | fade 120ms，不位移 |
| 上传列表新增条目（`NewMomentPage`） | 新条目 `.motion-rise-sm`（fade + 4px，120ms）；移除项直接消失 |
| 空态 ↔ 列表切换 | 复用 §4.3 内容入场，不单独做 |

**不做**：统计数字滚动动画、删除照片后的 masonry 重排动画（CSS columns 无 FLIP 能力，成本不成比例）。

## 7. 保留与收敛清单

| 项 | 处理 |
| --- | --- |
| `CoverStack` hover 扇形展开（含回弹曲线、阴影变化） | **原样保留，零改动**（用户决定） |
| `MomentStrip` 滚动缩放/透明度 | 保留机制，参数收敛：`MIN_SCALE` 0.82→**0.90**，`MIN_OPACITY` 0.55→**0.72**，边缘不再糊成一片 |
| 全站 `transition-colors` | 保留（状态可见性，非装饰动效） |
| 登录/找回密码页 `auth-reveal` 错峰入场 | 保留（既有体系） |
| `Timeline` "跳到最新" smooth scroll | 保留 |
| press 缩放 / hover 位移 / 图标旋转装饰 | 现状没有，后续也不加 |

## 8. 无障碍与降级

- 所有自定义 CSS 动画类带 `motion-reduce:animation-none`（或媒体查询内 `animation: none`）；WAAPI 触发前检查 `matchMedia("(prefers-reduced-motion: reduce)")`。
- HeroUI Spinner/Skeleton 自带减动效处理，不需额外干预；Spinner 容器保留 `aria-busy` / 现有 `aria-label` 语义。
- 动画不阻塞交互：路由入场期间页面可立即点击；大图退场期间忽略重复关闭。
- 不支持 WAAPI 的环境（理论上现代浏览器均支持）：直接显示终态，功能不受影响。

## 9. 实施计划（确认后执行）

**阶段一：切换（体感提升最明显）**

1. `src/styles/index.css`：动效令牌 + 通用类 + 减动效兜底。
2. `AppShell.tsx`：S1 路由入场（WAAPI）。
3. `PhotoViewer.tsx`：S3/S4/S5 打开、关闭、换图 + §4.4 原图加载态。
4. `FeaturedPage.tsx` / `MomentStrip.tsx`：S2 相册切换淡入 + `MIN_SCALE`/`MIN_OPACITY` 收敛。
5. `UserMenu.tsx`：S6 菜单开合。
6. `AuthPage.tsx`：S7 模式切换淡入。

**阶段二：加载与更换**

7. `skeleton.tsx`：HeroUI Skeleton 接入 + 全局 pulse 覆写；`MomentStrip` pending 占位对齐。
8. 七处 busy 按钮换/加 HeroUI Spinner（§4.1 表，`AuthPage` 两处）。
9. `PhotoMasonry` / `CoverStack` / `MomentStrip` 图片 onLoad 淡入。
10. 上传进度条 150ms、新增条目入场、精选徽章 fade。

每阶段结束跑 `pnpm typecheck && pnpm lint && pnpm test`（涉及构建配置则加 `pnpm build`），如实报告结果。不 commit、不 deploy。

## 10. 验收标准

- [ ] 路由切换有 200ms 淡入，且切换后表单/查询状态不丢失（无重挂载）。
- [ ] 大图打开/关闭/换图均有动效，Esc 关闭同样播退场；快速连按不残留遮罩。
- [ ] 精选页切相册整体淡入；滚动胶片时标题**不**逐帧闪动。
- [ ] 所有 busy 按钮显示 HeroUI Spinner（current 色），界面无品牌紫之外的第二彩色引入。
- [ ] 骨架为 HeroUI Skeleton，2.4s 低幅呼吸；骨架→内容有淡入。
- [ ] 四类图片（masonry/大图/封面堆/胶片）加载淡入，缓存命中不闪。
- [ ] `CoverStack` hover 扇形展开与现状完全一致。
- [ ] 系统开启"减少动态效果"后：无位移/缩放动画，Spinner/Skeleton 静止，功能完整。
- [ ] `pnpm typecheck && pnpm lint && pnpm test` 全部通过。

## 11. 范围外（本期不做）

- 删除照片后的布局重排动画（FLIP）。
- 统计数字滚动。
- 页面退场转场、共享元素转场（封面→大图）。
- 引入 framer-motion 或其他动画库。
- 移动端手势类动效（下拉刷新、滑动删除等）。

## 12. 追加：精选页「插入瞬间」动效（用户批准的豁免）

> 后续追加。用户明确要求的交互，参考 Dribbble 照片日记概念稿；豁免 §1 的位移/缩放限制与 §11 的共享元素排除，仅限本场景。不引入动画库（纯 CSS transition + FLIP）。

**交互**：精选页底部「添加」按钮（圆角矩形）点击后飞入胶片带，落在当前聚焦卡片右侧的插入点；虚线框围绕落点展开，框内左侧为图片占位（示例装饰）与加号磁贴，右侧竖排提示「在此 / 添加 / 瞬间」（两字一行，`font-display`）。**整个虚线框是点击区**，点击进入新建瞬间页；点击框外、Esc 或窗口 resize 取消并反向收回。

**编排**（常量在 `src/components/timeline/insertion.ts`，几何纯函数带 Vitest 测试）：

| 阶段 | 时长 | 内容 |
| --- | --- | --- |
| opening | 350ms | 按钮 FLIP 克隆（fixed，transform translate+scale 40→48）飞向磁贴；卡片让位：锚点及左侧卡片左移、右侧卡片右移 `(boxW+gap)/2`（translate 过渡）；虚线框从磁贴周围 64px 种子矩形长到终态（left/top/width/height 过渡，SVG `stroke-dasharray` 边框，圆角与虚线不变形）；胶片带锁定（overflow hidden + snap none + 拖拽/点击守卫） |
| 内容入场 | 160/240ms 延迟 | 图片占位、提示文案按静默词汇（opacity + 4px）错峰淡入；磁贴在 350ms 落点时刻瞬时出现，与克隆无缝重合 |
| open | — | 克隆驻留即磁贴；外点/Esc/resize 监听生效 |
| closing | 260ms | 全部反向：克隆从**当前插值姿态**冻结后飞回（可中断，非倒带）、虚线框缩回种子、卡片归位、内容 140ms 淡出；300ms 后卸载并解锁胶片带 |

缓动统一 `cubic-bezier(0.32, 0.72, 0, 1)`。虚线框几何过渡是单元素 left/top/width/height 动画（§2 性能约束的例外，换取虚线图案与圆角不变形）。

**减动效**：跳过飞行与全部过渡，虚线框直接呈现终态、磁贴直接可见；取消同样瞬时。

**落点**：`MomentStrip.tsx`（overlay + 让位 + 锁定）、`FeaturedPage.tsx`（相位状态机 + 克隆 + 取消监听）、`index.css`（`.insertion-frame` / `.insertion-item` / `.insertion-tile`，含 `prefers-reduced-motion` 兜底）。

**iOS 镜像**（`ios/DayTale/Features/Featured/`）：`matchedGeometryEffect` 承担飞行，插入槽进 `LazyHStack` 让卡片自然让位，`scrollPosition` 把槽居中（横版封面占满宽度时插入点不在屏内）；时序常量在 `InsertMotion`，与本表一致，减动效走 `UIAccessibility.isReduceMotionEnabled`。