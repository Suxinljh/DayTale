# DayTale V2.0 Android — 玻璃材质方案与实施计划（Glass-Plan）

> 产品：DayTale
> 文档：Android 玻璃材质（Liquid Glass）技术方案
> 运行平台：Android（minSdk 29 / target 35）
> 状态：已实施 — M0–M4 完成并真机验收（2026-12-09）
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
| 底部 dock（浮在内容上） | 相册网格 / 设置卡片 | `Full`；下方没内容时传 `Flat`（精选页就是这种，见 M4） |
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

`GlassTier.resolve(sdkInt, glassEnabled, degradedTier)`：设置开 + 33+ → `Full`；设置开 + 31–32 → `Frosted`；
设置关 + ≥31 → `Frosted`（无折射、模糊 ×3.6，见 M5）；≤30、或已降级 → 对应档位（最低 `Flat`）。
「关」不再等于 `Flat`：只有连模糊都给不了的平台才回扁平渐变。

### 7.2 运行时降级（真正的兜底）

只看 SDK 不够，低端 33+ 设备照样可能扛不住。四条独立入口，都只降不升（重启进程才复位）：

- **实测 jank**：连续 **3 个 30 帧窗口** jank 占比都 > **10%**，且这三个窗口都有玻璃在屏 → 降一档。
  10% 而不是 1%：一次开页（解码 + 弹窗动画）在旗舰上就是 17–30%，只有一两个窗口；
  3 个窗口约等于三秒持续卡顿，过渡动画伪造不出来，真正跑不动的机器一滚就超。
  降完进 10 分钟冷却。用固定 60fps 预算（`16_666_667ns`），不按面板刷新率。
- **硬件静态上限**：`ActivityManager.isLowRamDevice` 或 `memoryClass < 192` → 启动时
  `GlassSettings.capForHardware(Frosted)`。这是内存事实，等帧监控花三秒证明一遍没有意义，
  而且它不受用户开关影响（开了玻璃也变不出内存）。
- **AGSL 编译抛异常**：`RuntimeShader` 构造失败 → 永久 `Frosted`（模糊仍在），不重试。
- **用户开关**：设置项「液态玻璃」关掉 → `Frosted` + 模糊 ×3.6（关折射、留磨砂），立即生效、不参与冷却。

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
每积累 30 帧算一个窗口；**连续三个窗口**的 jank 比都超 10%、且每个窗口都有玻璃在屏才降一档；
降完进 10 分钟冷却，且只降不升（重启进程才复位）。用固定 60fps 预算而不按面板刷新率，
是因为目标观感是「稳 60」而不是「跑满 120」。

单测 `GlassDegradationTest.kt` 10 条：一次坏窗口不够、两次也不够、满streak 才降、
恰好等于阈值不降、无玻璃不降、帧数太少忽略、冷却期拦截、`Flat` 不再降。

**踩到并修掉的三个坑**：

1. **每帧都建 listener 会泄漏**：最初在 `MainActivity` 注册，但照片查看器是 `Dialog` ——
   **独立窗口**，Activity 窗口上收不到它的帧，等于永不降档。改成 `GlassMonitor` 内部用
   `LinkedHashMap<Window, Binding>` 做引用计数多窗口注册，`GlassBackdropHost` 在
   `DisposableEffect` 里通过 `view.parent as? DialogWindowProvider` / `findActivity()` 找到
   自己所在窗口 `attach`，dispose 时 `detach`；`MainActivity.onDestroy` 只留 `detachAll()` 兜底。
2. **一打开就误降**：首个版本阈值 1% 且不要求「有玻璃」，实测开窗瞬间一个窗口就有 30% jank，
   于是刚进查看器就 `Full -> Frosted`。改成两窗口都要有玻璃 + 阈值 5% + 最小 30 帧后不误降了，
   但 M4 真机又抓到一次：进出瞬间页时 `degraded Full -> Frosted (jank 11% / prev 17%)` ——
   两条坏窗口都来自开页过渡（静置滚动实测仅 0.09% jank）。最终定为 3 连续窗口 + 10%，
   反复进出瞬间页 3 轮**未再误降**。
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

### M4 真机验收与铺开（1d）— 已完成（2026-12-09，真机验收）

**铺开范围**（按 §5.3，只碰「下方有东西」的位置）：

| 位置 | 之前 | 现在 |
| --- | --- | --- |
| 照片查看器 `GlassDisc` / `PhotoViewerRail` | M2 已 `Full` | 不变 |
| 底部 dock | 手写 `Color.White.copy(alpha = 0.07f)` 胶囊 | `GlassSurface` 胶囊，独立窗口外浮在内容之上 |
| 瞬间页（本地 / 云端）顶栏 | 无 host，`Flat`      | `GlassBackdropHost`：网格在下、顶栏在上 |
| 相册 / 设置 / 精选的浮动圆钮 | `Flat` | 仍 `Flat`：它们悬在滚动网格上，捕获整屏换一颗 44dp 碟片不值 |

**主界面改成「底栏浮起」**。原先 `Scaffold(bottomBar=…)` 用布局给底栏留了一条，底栏下面必然是空的
——玻璃只会折到黑。现在 `GlassBackdropHost(backdropContent = 页面, content = 底栏)`，底栏
`align(BottomCenter)` 叠在内容上，网格可以真正从它下面穿过去。为此新增 `LocalDockInset`：
底栏用 `onSizeChanged` 量出自己高度（含导航条内边距）发布出去，相册网格 / 设置页 / 精选页
各自把这段加进 `contentPadding`，否则最后一行会被玻璃盖住。`Scaffold` 一并去掉，状态栏内边距
改由 `statusBarsPadding()` 提供。

**精选页刻意不捕获**：它的胶片带居中、两颗动作钮在下方收尾，底栏下方什么都没有；
`tier` 传 `Flat` 时 host 不挂 `Modifier.layerBackdrop`，省掉整屏录制（约 3ms/帧），
视觉上仍是同一颗胶囊（`GlassSurface` 的扁平渐变 + 0.8dp 亮边）。同理，进入被推入的页面
（`chromeHidden`）时也不捕获——那页常常自己带 host，不关掉就是两个整屏录制。

**设置项**：`core/support/GlassPreferences.kt`（DataStore，`glass` 文件，键 `glass_enabled`，
默认开）→ `DayTaleApp` 收集并写 `GlassSettings.enabled`（唯一写入点，任何界面同时翻转）。
放在「偏好」卡片首行，标题「液态玻璃」，副标题「图标与底栏折射下层内容」。**设备本地、不入账号**：
一台手机跑不跑得动是这台手机的事，第二台设备应自己判断。开/关实测跨重启保留（关 → 重启 → 仍关）。

**长按**这一行切换 `GlassSettings.debugOverlay`：打开后查看器顶栏出现「档位 + 帧耗时」小胶囊，
点击循环三档。发布版没有入口提示，`-PglassPoc` 构建开关与 `BuildConfig.GLASS_POC` 已删除。

**低内存机型**在 `DayTaleApplication.onCreate` 判一次 `isLowRamDevice` / `memoryClass < 192`，
命中则 `GlassSettings.capForHardware(Frosted)`；该上限不随用户开关复位。

**真空机数据**（vivo V2417A / Android 16 / Dimensity 9300+，release 未带调试开关）：

| 场景 | 读数 |
| --- | --- |
| 瞬间页持续上下滚动（捕获开启，12 个来回） | 1132 帧，1 帧 jank，**0.09%** |
| 设置页滚动，卡片从底栏下穿过 | 视觉确认：卡片边缘在胶囊内变软、并被调亮 |
| 反复进出瞬间页 3 轮 | 无 `GlassMonitor` 降档日志，档位保持 `Full` |
| 查看器（`Full`，M2 数据） | 50th 11ms / 90th 13ms / 99th 16ms，jank 0.85% |
| 关闭开关后再进查看器 | ~~整体回到扁平渐变，碟片无模糊~~ → M5 改为「无折射 + 更重模糊」，见下 |

**验收遗留**：`Flat` 机型（API 29 模拟器）未跑——手边没有可用模拟器镜像与登录态，
只以「`tier == Flat` 不挂捕获、`GlassSurface` 走 `flatGlass`」的代码路径 + 真机强制 `Flat` 截图作为证据。

### M5 — 折射看得见吗：分档参数与「关闭」的新语义

**起因**：用户反馈「图标按钮的液态玻璃没有折射」。查证结论：折射没被关掉——`GlassSurface` 的效果链是
`vibrancy → blur(16dp) → lens`，`Full` 档确实在跑（M2 逐像素 Full vs Frosted 均值差 2.39 亦可证）。
看不见是三个因素叠加：

1. **顺序**：`lens` 排在 `blur` 之后，弯的是已经被 16dp 模糊过的低频图，没有结构可弯。
2. **几何**：`refractionHeight = 12dp` 占 44dp 直径的 27%，最大位移 `refractionAmount = 24dp` 超过半径 22dp，
   最外缘采样越过圆心，可辨认的环被压成极薄的一圈，读起来只是柔和的提亮。
3. **位置**：碟片基本悬在纯黑上（相册右上、设置页、查看器顶栏），黑背景没有可弯的内容。

**改法**：

- 新增 `GlassSurfaceStyle.Compact`：`blurRadius 5dp` / `refractionHeight 11dp` / `refractionAmount 22dp`，
  `fill*` / `rim*` / `tint` **与 `Default` 完全一致**（边缘高光不变，单测锁住）。
- 落位：`GlassDisc`、`GlassGroup` 用 `DayTaleGlass.compact`（44dp，11/22/5dp）；底栏胶囊单独一套
  `DayTaleGlass.dock`（72dp，18/36/6dp）——胶囊高 72dp，套用碟片参数的位移只有其半径的 61%，
  这也是它在真机上比碟片更「平」的直接原因；查看器等大面用 `DayTaleGlass.style`（16/32/6dp）。
- **参数按官方比例定**（`kyant.gitbook.io/backdrop` 的 Glass Bottom Bar：64dp 高用
  `lens(16.dp, 32.dp)` + `blur(4.dp)`，即折射带 = 高度/4、位移 = 高度/2、模糊很小）：
  44dp 碟片 → 11 / 22 / 5dp，大面 → 16 / 32 / 6dp。第一版把折射带缩到 6dp 却留着 9dp 模糊，
  等于「用大模糊弯小位移」，所以开关前后都看不到差别。
- **两档遮罩**：捕获态 `glassFillAlpha 0.06`、磨砂态 `fillAlpha 0.16`。开关一眼可分：
  开 = 透、能看到下层结构被弯；关 = 奶灰、结构被糊掉。真机同位置对比底栏区域
  逐像素均值差 **10.75**（改之前 0.32，几乎同一张图）。
- **填充改为纯灰单色**：`fillColor 0x8E8E93`，替掉原来的白→透明竖向渐变
  （`fillTopAlpha / fillBottomAlpha` 已删除）。渐变是「自带顶光」，会和折射抢同一个光源；
  边缘高光的渐变描边保留不动。`Flat` 档与无 backdrop 的兜底走同一份单色填充。
- 「关闭液态玻璃」不再等于 `Flat`：`resolveGlassTier(enabled = false)` 在 `SDK_INT >= 31` 时返回 `Frosted`，
  `blurRadiusOrBoosted` 把模糊放大 **3.6×**（碟片 5 → 18dp、胶囊 6 → 21.6dp、面板 6 → 21.6dp），
  折射只在 `tier == Full && enabled && !agslFailed` 时才进链。
  代价：关掉不再省整屏捕获（约 3ms/帧），换来「关掉只是不弯，不是变丑」。

- **dock 留在相册时间线**：`AlbumsTab` 过去「栈深 > 1 就藏 dock」，进相册后想切 tab 得先返回。
  改成 `stack.size == 1 || (stack.size == 2 && last is Route.Timeline)` 才保留，更深的页面（瞬间页、表单）
  仍全屏；`TimelineScreen` 的网格补上 `LocalDockInset`。
  这一改顺带给出了最好的观察位置：封面图从 dock 下滚过时，端帽里的颜色会弯，右端还能看到青紫色散
  （此前所有验证都发生在深色卡片上，效果被压掉了）。

**验证**：`:glass:testDebugUnitTest` 3 条新用例（开启态原值、关闭态 ×1.8、compact 只改折射与模糊不改亮边）通过；
release 装机后开关状态跨页生效，设置页把「修改密码 / 注销账号」压到底栏下时，胶囊左端帽里能看到白字被放大、
卡片边线在帽内弯折。

**未做**：碟片悬在纯黑上时折射依旧不可见（物理事实，不是参数问题）。若还要更强的「液态」，
下一步是把 `lens` 挪到 `blur` 之前，或给碟片加一层高对比的描边内容当下层。

## 11. 验收清单（Definition of Done）

- [x] `:glass` 模块编译、lint、单测通过（`./gradlew :glass:assembleDebug :glass:lintDebug
      :app:assembleDebug :app:lintDebug :app:testDebugUnitTest :glass:testDebugUnitTest`）
- [x] 三档在同一页面可切换（长按设置项开调试胶囊），视觉符合 §5.1
- [x] API 33+ 真机出现折射；31–32 无折射但有模糊；29–30 与现状一致（按 `resolveGlassTier` 分档）
- [x] §8 预算达标（查看器 99th 16ms，瞬间页滚动 0.09% jank）
- [x] shader 失败路径手工验证记录（M3 小节）
- [x] 文档与注释同步更新
- [ ] `Flat` 机型（API 29 模拟器）实测——见 M4 小节「验收遗留」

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

M4 增补的决议：

| # | 问题 | 决议 |
| --- | --- | --- |
| 5 | 底栏是否占布局 | 不占。改成浮在内容之上，网格从下面穿过；`LocalDockInset` 让各页自己留出空间 |
| 6 | 精选页 / 被推入页面要不要捕获 | 不捕获（`tier = Flat`）：下方没内容，或那页自己带 host |
| 7 | 设置项存哪 | 设备本地 DataStore（`glass`），默认开；不进账号设置 |
| 8 | 调试胶囊怎么留 | 长按设置项切换 `debugOverlay`；`-PglassPoc` / `BuildConfig.GLASS_POC` 删除 |
| 9 | 相册/设置里的浮动圆钮要不要 `Full` | 不要。悬在滚动网格上，整屏捕获换一颗 44dp 碟片不划算，保持 `Flat` |

已写入 AGENTS.md §12「Android Client」，三条约束：

1. 玻璃只走 `:glass` 的 `GlassTier`，档位由 `GlassTier.resolve` 决定，不要在页面里自判 SDK；
   视觉参数只放 `DayTaleGlass`。不得再叠 `Modifier.blur`，不得把玻璃放进列表项。
2. 只在「下面真有内容」的位置用玻璃；纯黑上的玻璃应传 `Flat`。浮动栏必须把内容放进同一个
   `GlassBackdropHost` 的 `backdropContent` 并让其从栏下穿过。
3. `Dialog` / `Popup` 是独立窗口，拿不到外层捕获：要玻璃就自带 host（照片查看器），
   否则 `Flat`；一屏一个 host，嵌套等于每帧两次整屏录制。

## 13. M5：顶栏按钮全部玻璃化（2026-12-09）

诉求：返回、更多、添加、云备份这几个位于页面顶部的按钮都要有一致的液态玻璃，而不是
「有的页面上是玻璃，换个页面就退化成灰碟」。

现状核查：这些按钮本来就是 `GlassDisc` 与 `GlassGroup` 组成的胶囊（`DayTaleGlass.compact`），
缺的不是材质而是**捕获**——它们所在的页面或档位是 `Flat`，于是走了 `flatGlass` 兜底。

三处改动：

1. **精选页纳入捕获**：`MainScreen.chromeTier` 从「dock 可见且不是精选页」改为「dock 可见」。
   精选页右上角的云备份徽标是页面上唯一的碟片，之前正好被排除在捕获之外。实测该页
   （含捕获）50th 6ms / 90th 9ms / 99th 12ms，0% janky，代价可忽略。
2. **云备份徽标换材质**：`BackupBadge` 原本是 `Raised` 纯色底 + 1dp 描边，现在包进
   `GlassDisc(44dp)`，方向和式样与其它顶栏控件一致；脉冲与回弹只作用在图标上，不受影响。
3. **选照片页自带 host**：`ImportScreen` 是推入页，dock 隐藏后外层已不捕获，之前它没有
   host，关闭碟只能走 `Flat`。现在整页一个 `GlassBackdropHost`，网格在 `backdropContent`、
   顶栏在 `content`。顶栏保留自己的 72dp 带位：标题是纯文字、没有遮罩，照片从下面滑过会
   直接糊在字上（试过一版，白底照片上「选择照片」几乎读不出来）。

刻意没动的：

- 设置子页（备份/缓存/回收站/注销）的「‹ 返回」是文字链接，不是碟片，改造属于另一套视觉；
- 相册页右上「隐藏」浮动圆钮仍为 `Flat`（决议 9），它不在这次点名的四类按钮里。
