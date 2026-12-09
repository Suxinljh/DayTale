# DayTale V2.0 Android — 玻璃材质方案与实施计划（Glass-Plan）

> 产品：DayTale
> 文档：Android 玻璃材质（Liquid Glass）技术方案
> 运行平台：Android（minSdk 29 / target 35）
> 状态：实施中 — M0/M1/M2/M3 已完成并在真机验证（2026-12-09），M4 未开始
> 关联：`Technical-Spec.md` §2 技术选型、`PRD.md` §UI 约定
> 行为基线：`ios/DayTale/Design/GlassCircle.swift`（`glassEffect(.regular[.interactive()], in: .circle)`）

## 1. 背景

iOS 侧用系统 `glassEffect` 给圆形按钮、moment 菜单、底部 dock 做玻璃；Android 侧当前是约定好的降级实现：半透明白色竖向渐变 + 0.8dp 亮边（`design/Components.kt` 的 `GlassDisc` / `GlassGroup` / `MainScreen.kt` 的 `GlassDock`），源码注释明确写了 “Android has no system glass effect… Never a third-party blur”。

目标是让 Android 拿到接近 iOS 的玻璃质感，同时不给低端设备和旧系统带来不可接受的成本。

## 2. 结论摘要

1. **一套捕获，三档效果**，不是两套实现互相兜底。
2. 捕获设施（把背景录进 `GraphicsLayer` 再裁剪回填）是 Full 与 Frosted 共用的，省掉的只是 AGSL 折射那一环，不是捕获本身。
3. Compose 没有 Flutter 那种 `BackdropFilterLayer`，`Modifier.blur` 模糊的是节点自身内容，所以「磨砂」在 API 31–32 上同样要走捕获路径，**在 API 29–30 上两档都做不了，只能退回现有渐变**。
4. 因此分档为：`Full`（33+，模糊 + 折射）/ `Frosted`（31–32，模糊 + 解析高光）/ `Flat`（29–30 或运行时降级，现有渐变）。
5. 引入方式为**源码内联**（路线 A）：把 `Kyant0/AndroidLiquidGlass` 的 `backdrop` 模块（Apache-2.0，2551 行）内联成本地 Gradle 模块，用现有 Kotlin 2.2.21 + Compose 1.7.7 编译，不升级整条工具链。

## 3. 为什么不能直接引依赖

实测数据（`io.github.kyant0:backdrop-android:2.0.2`）：

| 项 | 库要求 | DayTale 现状 | 后果 |
| --- | --- | --- | --- |
| AAR 元数据 | `minCompileSdk=37`、`minCompileMinorSdk=2` | `compileSdk = 35` | AGP 直接报错，构建失败 |
| Kotlin 元数据 | `mv = 2.4.0`（Kotlin 2.4.21 编译） | Kotlin 2.2.21 | 读不了，编译失败 |
| 传递依赖 | `org.jetbrains.compose.foundation:foundation-android:1.13.0` → `androidx.compose.foundation:foundation-android:1.13.0` | compose-bom 2025.01.01（Compose 1.7.6） | 整个 Compose 栈被抬到 1.13 |
| 构建工具 | AGP 9.5.3 | AGP 8.13.2 | 需连带升 Gradle 9 |

回退旧版也不行：最老的 `1.0.6` 仍要求 Kotlin 2.3.10 + Compose 1.10.3。

**结论**：直接 `implementation` 会把「一个视觉特性」变成「整条工具链升级」，风险外溢到 Room/KSP/全部 UI。不采用。

## 4. 为什么源码内联可行

已核对 `ui-android:1.7.7` / `ui-graphics-android:1.7.7` 字节码，库用到的 API 全部存在：

| API | 1.7.7 状态 |
| --- | --- |
| `DelegatableNodeKt.requireGraphicsContext` | 存在 |
| `GraphicsContext.createGraphicsLayer` / `releaseGraphicsLayer` | 存在 |
| `GraphicsLayer.record(IntSize, Density, LayoutDirection, block)` | 存在（`record-mL-hObY`） |
| `GraphicsLayer.drawLayer` / `topLeft` / `clip` | 存在 |
| `GraphicsLayer.renderEffect` | 存在（关键，缺它就得换实现） |
| `RenderEffect` / `BlurEffect` | 存在 |
| `androidx.compose.ui.graphics.layer.CompositingStrategy` | 存在 |

需要做的适配（机械改动，不改算法）：

- 剥掉 KMP 结构：`commonMain` / `androidMain` 的 expect-actual（`Platform.kt`、`RuntimeShader.kt`、`internal/RenderEffect.kt`、`internal/Paint.kt`）合成单一 Android 源集。
- 去掉 `io.github.kyant0:shapes` 依赖，`lens()` 只保留 `CornerBasedShape` / `AbsoluteRoundedCornerShape` 分支（DayTale 只用 `RoundedCornerShape` / `CircleShape`）。
- 保留 `Shaders.kt` 里的 AGSL 原文不动（含折射与色散两段）。

**兜底判断**：若 M0 编译验证超过 1.5 个工作日仍卡不通，转 Plan B —— 不内联，自己写 blur-only 版本（约 300 行：捕获 + `BlurEffect` + 解析描边），放弃折射。

## 5. 三档设计

### 5.1 档位定义

| 档位 | 生效条件 | 效果链 | 视觉 |
| --- | --- | --- | --- |
| `Full` | `SDK_INT >= 33`、设置项开启、且未降级 | 捕获 → `BlurEffect` → AGSL 折射（含色散）→ 解析高光 | 边缘弯折、内容被“吸”进来，接近 iOS |
| `Frosted` | `SDK_INT in 31..32`，或 Full 被降级 | 捕获 → `BlurEffect` → 解析高光 | 磨砂 + 亮边 + 高光，无折射 |
| `Flat` | `SDK_INT <= 30`，或强制省电 | 无捕获，现有渐变 + 0.8dp 描边 | 现状，保证不劣化 |

`Frosted` 不引入第二套着色器：它就是 Kyant 的 `drawBackdrop(effects = { vibrancy(); blur(...) })` + 默认 `Highlight`，与 `Full` 共用同一节点和同一次捕获，只是效果链少一个 `lens()`。

### 5.2 初始参数（待真机调）

| Token | Flat | Frosted | Full |
| --- | --- | --- | --- |
| `blurSigma` | — | 16dp | 16dp |
| `tint`（白） | 0.07α（dock）/ 0.16→0.05 渐变（disc） | 0.06α | 0.06α |
| `rimWidth` | 0.8dp | 0.8dp | 0.8dp |
| `rimAlpha` | 0.20 → 0.06 | 0.20 | 0.20 |
| `specular` | — | `Highlight.Default` | `Highlight.Default` |
| `refractionHeight` | — | — | 12dp |
| `refractionAmount` | — | — | 24dp |
| `chromaticAberration` | — | — | 开启（首版，见 §12 决议 4） |

所有数值集中到 `design/Tokens.kt`，组件内不允许出现魔数（AGENTS.md §7）。

### 5.3 关键约束：黑底上没有玻璃

DayTale 是纯黑底、暗色唯一主题。模糊一张黑图、折射一张黑图，肉眼都看不出来。**玻璃只在“有内容从下面经过”的位置才有意义**：

| 位置 | 下方内容 | 建议档位 |
| --- | --- | --- |
| PhotoPager / 全屏查看器的 `GlassDisc` | 照片 | `Full` |
| PhotoViewerRail | 照片 | `Full` |
| 底部 dock（时间线/相册有封面） | 图片封面 | `Full`（列表空态时视觉等同 Flat） |
| MomentView 的 `GlassGroup` | 照片 | `Full` |
| 设置 / 表单 / 纯黑页 | 黑 | `Flat` |
| 弹层（Dialog / Popup） | 独立 window | `Flat`（拿不到 backdrop） |
| `LazyColumn` 列表项 | 滚动 | 禁止玻璃 |

## 6. 架构

### 6.1 模块

新增本地模块 `android/glass/`（`com.android.library`，namespace `top.luckysuxin.daytale.glass`，`minSdk 29`、`compileSdk 35`、JVM 17、Kotlin 2.2.21），`:app` 以 `implementation(project(":glass"))` 引入。不发布、不跟上游。

模块内文件分三层：

```
glass/src/main/kotlin/.../glass/
  backdrop/     # 内联自 Kyant：Backdrop、LayerBackdrop、DrawBackdropModifier、Shaders
  effect/       # 对外暴露的三档封装
  GlassSurface.kt / GlassBackdropHost.kt / GlassTier.kt
```

### 6.2 对外 API（示意，非最终签名）

```kotlin
enum class GlassTier { Full, Frosted, Flat }

@Composable
fun GlassBackdropHost(
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,      // 内部给 content 挂 Modifier.layerBackdrop
)

@Composable
fun GlassSurface(
    shape: Shape,
    modifier: Modifier = Modifier,
    tier: GlassTier = LocalGlassTier.current,
    live: Boolean = true,                 // false → 用 Flat 渲染（列表/弹层）
    content: @Composable BoxScope.() -> Unit,
)
```

约束：

- 一个页面只有一个 `GlassBackdropHost`；同屏所有玻璃复用同一个 `Backdrop`，避免每块各捕获一次（对应 fnmusic 的 `GlassBackdropGroup`）。
- `GlassSurface` 自己内部处理 clip 与 padding，**不允许**外部再套 `Modifier.blur`，避免双模糊。
- `Flat` 档必须能独立工作：不依赖 host，行为与今天的 `GlassDisc` 像素级一致。

### 6.3 捕获与绘制流程（与库一致，供评审理解成本）

1. `GlassBackdropHost` 给页面内容挂 `Modifier.layerBackdrop`；
2. 内容每次绘制后，把内容录进一张 `GraphicsLayer`（全屏尺寸）；
3. 每块 `GlassSurface` 绘制时，按自身坐标从那张 layer 反算偏移，裁剪形状后画进来；
4. 效果链（`RenderEffect.createChainEffect`）：`BlurEffect` →（Full）`RuntimeShaderEffect`（AGSL 折射）→ 高光/描边叠加；
5. 模糊需要外扩，节点按 `padding = blurRadius` 扩边，避免边缘露底。

## 7. 降级与运行时策略

### 7.1 静态分档

`GlassTier.resolve(sdkInt, glassEnabled, degradedTier)`：设置开 + 33+ → `Full`；设置开 + 31–32 → `Frosted`；设置关、或 ≤30、或已降级 → 对应档位（最低 `Flat`）。

### 7.2 运行时降级（真正的兜底）

只看 SDK 不够，低端 33+ 设备照样可能扛不住。触发任一条件即降一档，且本进程内粘滞（附 10 分钟冷却，避免抖动）：

- 玻璃页面滚动期间 jank 帧占比连续两个 5s 窗口 > 1%；
- `ActivityManager.isLowRamDevice == true` 或 `memoryClass < 192`；
- AGSL 编译抛异常（`RuntimeShader` 构造失败）→ 直接永久 `Frosted`，不重试；
- 用户手动开关：设置项「玻璃材质」关掉时直接 `Flat`，立即生效、不参与冷却（见 §12 决议 2）。

### 7.3 预热

AGSL 首次编译会让第一帧明显卡顿。启动后（首帧之后、`Dispatchers.Default`）预编译一次折射 shader 并丢弃，失败则标记 `agslAvailable = false`。库本身只有运行时缓存，没有 prewarm API，需要我们自己加。

首版带色散，折射有两段 AGSL（`RoundedRectRefractionShaderString` 与 `RoundedRectRefractionWithDispersionShaderString`），只预热色散那一段即可（普通版不再使用）。

## 8. 性能预算与验证方法

预算（单页，1080×2400 参考机）：

| 指标 | 预算 |
| --- | --- |
| 捕获 layer 内存 | 1 张全屏 RGBA ≈ 9.9 MB（每页一份，全局不叠加） |
| 同屏玻璃元素 | `Full` ≤ 4（开启色散后收紧，见 §12），`Frosted` ≤ 8 |
| 滚动 jank 帧占比 | < 1% |
| 常驻内存增量 | < 30 MB |
| 首屏帧耗时增量 | < 16 ms（含预热异步，不阻塞首帧） |

色散版 shader 对边缘像素要做三个通道的独立偏移采样，所以 `Full` 的同屏上限从 5 收紧到 4；超过就应当拆页面或降档，而不是硬塞。

测量方法：

- `adb shell dumpsys gfxinfo <pkg> framestats` 取 jank 帧；
- Android Studio Profiler / `dumpsys meminfo` 取内存增量；
- 真机：vivo 实机 + 一台 API 29 模拟器（只为验证 Flat 不崩，不看性能）；
- 每档至少各跑一次「进入页面 → 连续滑动 60s → 退出」。

## 9. 风险登记

| # | 风险 | 影响 | 缓解 |
| --- | --- | --- | --- |
| R1 | 捕获是每帧一次全屏离屏录制 | 列表滚动必然掉帧 | 只用于固定 chrome；列表项禁止；一页一个 host |
| R2 | 每块玻璃各自离屏 | 多块时 GPU 峰值高 | 共享 host + 元素数量上限 |
| R3 | AGSL 编译失败（低端 Mali） | 崩或黑块 | try/catch + 永久降档（§7.2） |
| R4 | 首次编译卡顿 | 首帧抖动 | 启动预热（§7.3） |
| R5 | Dialog/Popup 独立 window | 拿不到背景 | 弹层一律 `Flat` |
| R6 | 双模糊（外部再叠 `Modifier.blur`） | 观感发灰、成本翻倍 | API 不暴露 blur 参数，代码评审卡 |
| R7 | vendor 与上游漂移 | 后续想升级成本高 | 锁 commit，补丁写进模块 README，不追上游 |
| R8 | 三档视觉走偏 | 同组件在不同机型两个样 | 单组 token 驱动；`Flat` 与现状像素级对齐作为基线 |
| R9 | 与既有设计约定冲突 | 文档失真 | 已批准修改，M4 同步 `Components.kt` 注释与 AGENTS.md §12（§12 决议 3） |

## 10. 实施计划

总计约 3–4 个工作日到「一屏可用 PoC」，之后按页铺开。

### M0 编译验证（0.5–1d）— 已完成（2026-12-09）

- 内联 `backdrop`，剥 KMP 结构，去 `kyant-shapes`，落 `:glass` 模块。
- 验收：`cd android && ./gradlew :glass:assembleDebug` 通过；`:app:assembleDebug` 通过；`lintDebug` 无新增 error。
- 失败超 1.5d → 转 Plan B（blur-only 自研）。
- 实测：全部通过；适配清单与理由见 `android/glass/README.md`。

### M1 组件与三档（1d）— 已完成（2026-12-09）

- `GlassSurface` + `GlassTier` + token 接入；`Flat` 先跑通，与现有 `GlassDisc` 做像素对比（同尺寸截图 diff）。
- 验收：三档可强制切换（debug 开关），`Flat` 与现状无可见差异。
- 实测：`GlassSurface` / `GlassBackdropHost` / `GlassSettings` / `DayTaleGlass` 落地，`GlassDisc`、`GlassGroup` 改为走 `GlassSurface`；`resolveGlassTier` 6 条单测通过。
  像素对比**未做**（当时无真机/模拟器连接），`Flat` 一致性靠复用同一套渐变参数保证。

### M2 单页接入（0.5d）— 已完成（2026-12-09，真机验证）

- 只改 PhotoPager：加 `GlassBackdropHost`，关闭按钮走 `GlassSurface`。
- 验收：`Full` 上画面出现边缘折射；`Frosted` 有模糊与亮边；`Flat` 与今天一致；三档切换不闪、不黑。

**改动**

`PhotoPager` 的 `Dialog` 内容拆成 host 的两个槽：`backdropContent` = 下拉手势 + `HorizontalPager`（整块照片），
`content` = 顶栏（关闭 + 页码）、底部操作栏、PoC 档位标签。`GlassBackdropHost` 的两个槽改成 `BoxScope`
接收者，否则 chrome 拿不到 `Modifier.align`。整屏一个 host、一次捕获，X 与底部 4 个 disc 共用。

**真机实测（vivo V2417A / Android 16 / API 36 / Dimensity 9300+）**

纵向拖动查看器 3 个来回，`dumpsys gfxinfo`（每档 216–252 帧）：

| 档位 | 50th | 90th | 99th | Janky |
| --- | --- | --- | --- | --- |
| Full（捕获 + 模糊 + 折射 + 色散） | 11ms | 13ms | 16ms | 0.85% |
| Flat（不捕获） | 8ms | 11ms | 12ms | 0.00% |

- 捕获本身约 3ms/帧（Flat→Full 的中位数差），5 个玻璃面在同屏内是边际成本可忽略的。
- 三档在同一位图下逐像素比较：Full vs Flat 均值差 7.36、峰值 207；Full vs Frosted 均值差 2.39 ——
  差异确实来自折射而非色调，`Frosted` 保留模糊但边缘不做位移。
- 色散（首版开启）在这台设备上肉眼几乎看不出，要放大到 2.5× 才勉强在边缘看到分色。
- 截图证据：`glass-poc/tier-full.png`、`glass-poc/tier-frosted.png`、`glass-poc/tier-flat.png`（同一位置 2× 放大）。

**过程中发现的两个真 bug**

1. `lens()` 在 attach 阶段就被调用，此时 `BackdropEffectScope.size` 还是 `Size.Unspecified`，
   `cornerRadii` 里 `size.minDimension` 直接抛 `IllegalStateException: Size is unspecified` ——
   进查看器必崩。修法是 `lens()` 开头 `if (!size.isSpecified) return`，靠 `DrawBackdropNode`
   在首次绘制（size 已知）时重新 apply 整条 effect 链补上。
2. `GlassBackdropHost` 原先无论档位都录背景，`Flat` 白付一次全屏 `GraphicsLayer.record`（约 3ms/帧）。
   改为 `Flat` 时不挂 `Modifier.layerBackdrop`，树形不变所以不丢状态。这直接兑现了 §7 里
   「弱机退回 Flat」的意义 —— 否则降档只省了 blur，没省最贵的那步。

**未验证**

- `Flat` 与 M2 之前的旧包没做像素 diff：真机上只有 `.debug` 后缀的调试包才是新代码，
  而登录态在 release 包里，覆盖安装后旧包已不存在，没有可回滚的对照。改成「参数逐字相同 +
  同一条 Modifier 链」作论证。
- 只在 1080×2400 级别的旗舰上测过；低端机、2K 屏、120Hz 下的表现未测。
- 色散参数（`chromaticAberration = true`）在真实照片上是否「好看」仍需你肉眼判断。

### M3 降级与监控（0.5–1d）— 已完成（2026-12-09，真机验证）

代码：`GlassDegradation.kt`（纯函数策略）／`GlassMonitor.kt`（帧采样）／`GlassPrewarm.kt`（预热）／
`GlassSettings` 扩展（`agslFailed`、`debugOverlay`、`glassSurfacesOnScreen`、`degradeTo()`）。

**降档策略**：`Window.OnFrameMetricsAvailableListener` 取平台真实帧数据（含 GPU 耗时），
每积累 30 帧算一个窗口；**连续两个窗口**的 jank 比都超 5%、且**两个窗口都有玻璃在屏**才降一档；
降完进 10 分钟冷却，且只降不升（重启进程才复位）。用固定 60fps 预算而不按面板刷新率，
是因为目标观感是「稳 60」而不是「跑满 120」。

单测 `GlassDegradationTest.kt` 9 条：一次坏窗口不够、连续两次降、恰好等于阈值不降、
前一窗口无玻璃不降、帧数太少忽略、冷却期拦截、`Flat` 不再降。

**踩到并修掉的三个坑**：

1. **每帧都建 listener 会泄漏**：最初在 `MainActivity` 注册，但照片查看器是 `Dialog` ——
   **独立窗口**，Activity 窗口上收不到它的帧，等于永不降档。改成 `GlassMonitor` 内部用
   `LinkedHashMap<Window, Binding>` 做引用计数多窗口注册，`GlassBackdropHost` 在
   `DisposableEffect` 里通过 `view.parent as? DialogWindowProvider` / `findActivity()` 找到
   自己所在窗口 `attach`，dispose 时 `detach`；`MainActivity.onDestroy` 只留 `detachAll()` 兜底。
2. **一打开就误降**：首个版本阈值 1% 且不要求「有玻璃」，实测开窗瞬间一个窗口就有 30% jank，
   于是刚进查看器就 `Full -> Frosted`。改成两窗口都要有玻璃 + 阈值 5% + 最小 30 帧后，
   真实阈值下连划 12 次（`dumpsys gfxinfo` 6.99% 聚合 jank）**未误降**，档位稳定在 `Full`。
3. **`lens()` 在 attach 阶段被调用时 `size` 还是 `Size.Unspecified`**，`size.minDimension`
   直接抛 `IllegalStateException: Size is unspecified`，表现为「进查看器必崩」。见 M2 小节。

**AGSL 失败路径**（手工注入验证）：把色散版 shader 源码改坏后，`prewarmRefraction()` 抛出
`RuntimeShader.<init>` 编译异常并被捕获，日志有完整堆栈，app 正常进入 `Frosted 10ms`，
碟片仍有模糊——**回退可用、不崩**。顺带反证：app 只用色散版，
`RoundedRectRefractionShaderString`（无色散）在包里没有调用点。

**预热**：`MainActivity` 首帧后 `postOnAnimation` → 后台 daemon 线程构造一次色散 shader 再丢弃。
换来的是一进查看器不卡一下；代价是启动后多一段 ~几十毫秒的后台编译。

**调试覆盖层**：查看器顶栏 `GlassTierChip` 显示 `档位 + 最近帧耗时`，`LaunchedEffect` 每 500ms
轮询 `GlassMonitor.lastFrameMillis`（普通 `@Volatile` 字段，不进 Compose state，避免每帧重组），
点击循环三档。由构建设计开关 `-PglassPoc=true` 或 `GlassSettings.debugOverlay` 门控，M4 移除前者。

### M4 真机验收与铺开（1d）

- 预算达标后，按 §5.3 的表逐页接入 `GlassDisc` / `GlassGroup` / `GlassDock` / `PhotoViewerRail`。
- 验收：§8 全部指标达标；`Flat` 机型（API 29 模拟器）无崩溃、无视觉回退。
- 收尾：改 `Components.kt` 的 “Never a third-party blur” 注释；AGENTS.md §12 增补一条玻璃约束（拟稿见 §12）；本文件状态改为「已实施」；按「一个大功能一次提交」的约定单独 commit（需你明确指示才提交）。

## 11. 验收清单（Definition of Done）

- [ ] `:glass` 模块编译、lint、单测通过（`./gradlew :app:assembleDebug :app:lintDebug :app:testDebugUnitTest`）
- [ ] 三档在同一页面可切换，视觉符合 §5.1
- [ ] API 33+ 真机出现折射；31–32 无折射但有模糊；29–30 与现状一致
- [ ] §8 四项预算全部达标
- [ ] shader 失败路径有测试或手工验证记录
- [ ] 文档与注释同步更新

## 12. 决议记录（2026-12-09 确认）

| # | 问题 | 决议 |
| --- | --- | --- |
| 1 | 是否新增 `:glass` 本地模块 | 接受。新增 `android/glass/`，`:app` 以 `implementation(project(":glass"))` 引入 |
| 2 | `Full` 是否默认开启 | 做成设置项「玻璃材质」，默认开；关掉即 `Flat` |
| 3 | 是否修改 AGENTS.md | 同意，改 §12「Android Client」 |
| 4 | 首版是否开色散 | 开。`Full` 默认带色散，同屏上限相应收紧到 4 个（§8） |

随之固定的行为：

- `Full` 的生效条件多一项「设置项开启」（§5.1）；
- 设置项关闭时立即 `Flat`，不参与降级冷却（§7.2）；
- 预热只针对色散版折射 shader 一段（§7.3）；
- `Components.kt` 的旧注释与 AGENTS.md 同步更新，R9 视为已清除，剩下的是执行。

AGENTS.md §12 拟增补一条（M4 落地时写入）：

```markdown
- 玻璃一律走本地 `:glass` 模块的 `GlassTier`（`Full` / `Frosted` / `Flat`），
  视觉参数只放 `design/Tokens.kt`；不得在玻璃上再叠 `Modifier.blur`，
  不得把玻璃放进滚动列表，弹层（Dialog / Popup）一律用 `Flat`。
```
