# DayTale V2.0 Android — 玻璃捕获层改造方案（Glass-Capture-Rework）

> 产品：DayTale
> 文档：Android 液态玻璃「真模糊 / 真折射」捕获层重做方案
> 运行平台：Android（minSdk 29 / target 35 / 真机 API 36）
> 状态：**方案待评审**（2026-12-09）
> 前置文档：`Glass-Plan.md`（M0–M5 已实施）、`AGENTS.md` §12、`Technical-Spec.md` §2
> 关联代码：`android/glass/`、`android/app/.../design/Tokens.kt`、`android/app/.../feature/main/MainScreen.kt`

---

## 1. 一句话结论

现有玻璃的「模糊 + 折射」**从未真正渲染过**，看到的柔和全部来自半透明蒙层（veil）与亮边（rim）；根因是捕获层（`GraphicsLayer`）在当前 Compose 1.7.6 上只能"原样贴回"，一旦平移或套模糊就被平台丢弃。
修复分两条路：先用半天做三个小实验抢救 `GraphicsLayer`；若不成立，改为 fnmusic 同款的 **View 级位图快照**（画进 Bitmap → 模糊位图 → 当背景贴回）。

---

## 2. 现状与实测事实

真机 vivo V2417A（Dimensity 9300+，Android 16 / API 36，1260×2800，density override 525，1dp≈3.28px），release 变体，`adb` 拖拽停帧 + 截图取证。

| # | 事实 | 取证方式 |
| --- | --- | --- |
| F1 | 玻璃表面 = veil(6%) + rim + 图标，**里面没有背景像素** | 胶囊内文字与胶囊外完全等锐度 |
| F2 | 捕获层**本身有内容**：不做平移直接 `drawLayer(graphicsLayer)`，能把整屏页面抄进胶囊 | 胶囊内出现屏幕左上角内容（标题、状态栏区域） |
| F3 | 一旦经过库里的 `drawBackdrop`（`translate(-offset)` 后 `drawLayer`），**整层消失** | `offset=(275,2487)` 打印正确，但胶囊内无任何捕获内容 |
| F4 | 把捕获层放进 `Modifier.blur` 里：**整层被丢弃**；同层里自己画的矢量块/文字**能被正常模糊** | 品红方块 + 绿色文字在胶囊内是糊的，捕获内容不出现 |
| F5 | 给捕获层直接设 `renderEffect = BlurEffect(...)` 再 `drawLayer`：**不显示** | 胶囊内仍是 veil，无捕获 |
| F6 | 每帧 `graphicsLayer.toImageBitmap()` 返回成功（无异常），但 `drawImage` 出来**全透明** | 日志 `snap ok` 连续输出，画面无变化 |
| F7 | 模糊半径不是原因：6dp 与 60dp 观感一致 | 历史实验 `b60z.png` |

由此可得两个产品层面的解释：

- **文字不被模糊**：玻璃里没有像素，模糊无从发生。
- **开关 ON/OFF 差别不大**：OFF 只是把 6dp 抬到 21.6dp，而这条路径本来就是空操作。

> 注意：真机当前「液态玻璃」开关为**关闭**（`GlassSettings.enabled=false`），任何 ON/OFF 对比验收前都要先复位。

---

## 3. 根因判断

1. **RenderNode 嵌套限制**：Android 渲染器在「带 RenderEffect 的层」内绘制其它 `RenderNode` 时会把后者丢掉，所以 `Modifier.blur { drawLayer(...) }` 必然为空（F4/F5）。矢量块与文字是直接绘制，不受影响。
2. **平移路径失效**：`drawBackdrop` 依赖 `canvas.translate` + `drawLayer`，当前组合下平移后内容不可见（F3）。库的 `DrawBackdropModifier` 还额外挂 `layer.renderEffect`，同样被丢弃。
3. **`toImageBitmap` 拿不到像素**：说明该层在当前 Compose 版本下没有可读的已提交显示列表（F6），因此"先转位图再模糊"这条捷径也不通。

结论：**问题不在参数，而在捕获层的交付方式**。继续调 blur/alpha/lens 数字不会有任何效果。

---

## 4. 参考实现：fnmusic 的 FrostedGlassLayout

从 APK 解包（`/Users/suxin/Desktop/fnmusic`）反查：

- 组件：`com.teiron.libstyle.frosted.FrostedGlassLayout`、`FrostedGlassHostLayout`、`SharedFrostedGlassLayout`、`FrostedGlassStrokeRenderer`、`FrostedGlassFallbackShadow`。
- 属性：`frostedBlurRadius`、`frostedTintColor`、`frostedStrokeColor`、`frostedStrokeWidth`、`frostedCornerRadius`、`frostedRegionalSampling`、`frostedGlassEnabled`、`frostedGlassBackend`。
- 关键路径：`drawToBitmap` → 模糊 → 贴回；模糊手段 `ScriptIntrinsicBlur` / `RenderEffect`，并有降级日志 `RenderScript blur failed. Rendering unblurred snapshot`。

要点：它模糊的是**一张位图**，不是 RenderNode。位图是普通纹理，可以自由平移、缩放、上 RenderEffect，不存在 F3/F4 的丢弃问题。

---

## 5. 方案对比

### 方案 A（首选，0.5 天，验证成本低）：抢救 GraphicsLayer

只做三个小实验，每个实验判据明确，任一通过就不再换架构：

| 实验 | 做法 | 通过判据 |
| --- | --- | --- |
| A1 | 不用 `canvas.translate`，改设 `graphicsLayer.translationX/Y = -offset`，再在原点 `drawLayer` | 胶囊内出现**正下方**内容（不再是屏幕左上角） |
| A2 | A1 成立后，先 `drawLayer` 落一次画面，第二帧再 `toImageBitmap()` | `drawImage` 出来的不再是全透明 |
| A3 | A2 成立后，模糊改由位图承担（`Modifier.blur` + `drawImage`，或对位图预降采样） | 文字在胶囊下变糊 |

- 成立 → 只改 `GlassSurface.kt` + `LayerBackdrop.kt` 两个文件，M6 直接收尾，风险最小。
- 不成 → 走方案 B，并把 A 的结论写进 `AGENTS.md` §12 作为"不要再试"的红线。

### 方案 B（主方案）：View 级位图快照（fnmusic 同款）

结构与数据流：

```
┌─ FrostedGlassHostLayout (FrameLayout, 每屏一个) ─────────┐
│  ┌─ ComposeView（页面内容＝backdropContent）──────────┐  │
│  │  时间线 / 相册网格 / 设置页                        │  │
│  └───────────────────────────────────────────────────┘  │
│  每帧（仅内容变化时）：                                   │
│    bitmaps[双缓冲].erase → Canvas.draw(childView)         │
│    → 可选降采样/预模糊 → 发布给该 host 下所有玻璃表面      │
└─────────────────────────────────────────────────────────┘
        ▲ 玻璃 chrome（dock / 顶栏碟片）仍在**外层** Compose 树
```

- 位图规格：半分辨率（`scale = 0.5`），`ARGB_8888`，双缓冲复用，禁止每帧新建。
- 绘制公式：`srcRect = (glassPosOnScreen - hostOrigin) / scale`，`drawImage(src, dst)`，边缘按 `clamp` 采样，避免滚动到边界时露透明。
- 模糊：优先 `Modifier.blur(dp)` + `drawImage`（位图是纹理，不触发 F4）；若仍被丢弃，改成"位图先降到 1/4 再做两次双线性放大"的廉价模糊，零 RenderEffect 依赖。
- 关键取舍：**捕获只画子 ComposeView**，玻璃 chrome 在外层，天然没有"捕获到自己"的反馈环（fnmusic 的 host/content 双槽同构）。

风险与代价：

1. 子 ComposeView 是**第二个 Composition**，`CompositionLocal` 不跨 View 边界，需要显式桥接：主题色（`DayTaleColors`）、`LocalDockInset`、density、locale。这是方案 B 的主要工作量与回归面。
2. 页面内容变成嵌套 composition：滚动状态、`rememberSaveable`、导航参数都要留在子 View 内部，外层只保留 chrome。
3. 每帧一次内容重绘（半分辨率），需要实测；静止时应跳过重抓。

### 方案 C（保底）：放弃真模糊

只保留 veil + rim，把 veil 提到 0.35 左右、加一层细噪声，视觉上像磨砂但不模糊背景；同时把「关闭液态玻璃」语义改成"取消高光，加深蒙层"。
**不推荐**：与 iOS 质感差距明显，且用户已明确要求"文字也要糊"。

---

## 6. 实施计划（M6）

> 每个里程碑单独提交；提交/推送按用户指示执行（AGENTS.md §10/§9）。每步都要有真机截图取证，取证图落到 `docs/prd/V2.0-Android/glass-poc/m6/`。

### M6.0 复位与基线（0.5h）

1. 复位真机开关为 ON，确认 `tier=Full`。
2. 拍一组基线：时间线 / 设置页 / 相册网格 / 查看器，dock 压文字、压彩色封面各一张。
3. 把本方案的 F1–F6 取证图整理进仓库，替换 `Glass-Plan.md` 里"模糊已生效"的错误描述。

**验收**：基线图齐全，文档描述与实测一致。

### M6.1 方案 A 的三个实验（0.5 天，可能直接收尾）

按 §5 A1→A2→A3 顺序做，每个实验一次构建、一张截图、一句结论。
**验收**：三个都过 → 直接进 M6.5；任一不过 → 记录判据，转 M6.2。

### M6.2 捕获后端抽象（0.5 天）

在 `GlassSettings` 增加 `captureBackend: GraphicsLayer | View | Flat`（debug 可切），`GlassBackdropHost` 按后端分派，保证**旧实现随时可回滚**。
**验收**：切换开关后画面变化符合预期，`./gradlew :glass:lintDebug :app:lintDebug` 全绿。

### M6.3 FrostedGlassHostLayout + 快照协议（1.5 天）

- 新增 `android/glass/.../view/FrostedGlassHostLayout.kt`（FrameLayout，双缓冲位图、`dispatchDraw` 后按需快照）。
- 新增 `GlassSnapshot`（`bitmap`、`scale`、`originOnScreen`、`generation`），经 `LocalGlassSnapshot` 下发。
- `GlassBackdropHost` 增加 View 后端：外层 `AndroidView` 承载 host，`backdropContent` 进子 `ComposeView`，**显式桥接 CompositionLocal**（主题、`LocalDockInset`、density）。
- `GlassSurface` 新绘制路径：`scale` 换算 + `drawImage` + `Modifier.blur`，蒙层与亮边参数保持不变。

**验收**：时间线页 dock 下**文字确实变糊**（截图放大比对），设置页滚动中同样可见。

### M6.4 折射（AGSL on bitmap，1 天）

`RuntimeShader` 采样位图实现 `band/throw` 折射与色散；参数仍只在 `DayTaleGlass.dock` / `compact` / `style`。
**验收**：dock 压彩色封面时边缘出现位移与色散；`GlassSettings.agslFailed` 有兜底。

### M6.5 关全屏与性能（0.5 天）

- 覆盖：精选（无内容可折射 → 仍走 Flat）、相册网格、时间线滚动、设置页、moments 页、照片查看器（Dialog 自带 host）、导入页（自带 host）、横屏 rail。
- 性能：`dumpsys gfxinfo` + `GlassMonitor` 数据，目标 99th ≤ 16.6ms，无连续 jank 窗口；静止时零重抓。
- 内存：半分辨率位图 ×1 屏，记录实测峰值。

**验收**：性能数据入档，不触发运行时降级。

### M6.6 收尾（0.5 天）

- 删除 `DrawBackdropModifier` 里已确认失效的效果链（或整体标记 `@Deprecated` + 说明）。
- 更新 `AGENTS.md` §12：捕获=位图、模糊=位图、禁止在 RenderEffect 层内 draw RenderNode、一屏一 host 改为"一屏一快照"。
- 更新 `Glass-Plan.md`：新增 §14「M6 捕获层重做」，并修正"模糊已生效"的错误描述。

---

## 7. 验收清单（DoD）

- [ ] dock 下文字、封面、列表行在真机上**肉眼可辨地变糊**（dock 与设置页都要）。
- [ ] 「关闭液态玻璃」= 取消折射 + 模糊半径 ×3.6，ON/OFF 观感差异明显。
- [ ] 边缘高光（rim）与纯灰填充参数**完全不变**（用户明确要求）。
- [ ] `Full / Frosted / Flat` 三档行为与 `GlassTier.resolve` 一致，低端/旧系统不崩。
- [ ] 一屏一 host；Dialog/Popup 自带 host；顶栏所有碟片都有活着的 host。
- [ ] `pnpm typecheck && pnpm lint && pnpm test` 不变；`./gradlew :app:assembleRelease`、`:glass:testDebugUnitTest`、`:app:lintDebug` 全绿。
- [ ] 性能与内存数据入档。

---

## 8. 风险登记

| 风险 | 影响 | 缓解 |
| --- | --- | --- |
| 方案 B 的嵌套 composition 导致主题/inset 错乱 | 页面视觉回归 | 显式桥接 + 全屏逐个页面走查；先只接时间线一页做 PoC |
| 每帧重绘内容带来掉帧 | 观感与 60fps | 半分辨率 + 双缓冲 + 内容变化才重抓；必要时降到 30fps 快照 |
| `toImageBitmap` / `RenderNode` 在新 ROM 上行为不同 | 只在真机可验 | 保留 `captureBackend` 开关，可一键回退 |
| 折射 shader 在老驱动上编译失败 | 崩溃 | `agslFailed` 已有兜底，降 `Frosted` |
| 方案 A 全部失败却已改乱现有代码 | 返工 | M6.1 只在独立分支/临时 stash 里做，不留半成品 |

---

## 9. 待确认的三个取舍

1. **走哪条路**：先按 §5 A 做 0.5 天实验，还是直接上方案 B？（推荐先 A，成功率高性价比）
2. **分辨率**：半分辨率够不够（dock 文字糊度已足够，端到端省一半带宽）？还是要全分辨率换取更"细腻"的糊？
3. **重构范围**：方案 B 需要把每屏页面内容搬进子 ComposeView，是否接受"MainScreen 结构改一次、后续页面逐步接入"，还是要求一次性全屏切换（工作量翻倍、回归面大）？

---

## 10. 原型验证记录（2026-12-09 15:10）— 方案 B 走不通

当场按"直接上方案 B / 半分辨率 / 一次性全切"做了可运行原型，结论是**方案 B 的软件位图路线不成立**，证据如下。

### 10.1 决定性异常

```
java.lang.IllegalArgumentException: Software rendering doesn't support drawRenderNode
    at android.graphics.Canvas.drawRenderNode(Canvas.java:2566)
    at androidx.compose.ui.graphics.layer.GraphicsLayerV29.draw(...)
    at top.luckysuxin.daytale.glass...BitmapBackdropNode.draw
```

- `Canvas.drawRenderNode` 在**软件画布**上直接抛异常，所以任何"把捕获层转成 Bitmap"的尝试（`toImageBitmap`、`drawLayer` 进位图）都不可能拿到像素。这也解释了 F6：`toImageBitmap()` 吞掉异常后返回一张空图。
- 硬件路径下 `drawLayer` 又**忽略 canvas 平移**，并会在 `Modifier.blur` 的 RenderEffect 层里被整层丢弃。三条路同时堵死，与参数无关。

### 10.2 View 级快照的原型结果

按方案 B 实现了 `GlassHostView`（FrameLayout + 子 `ComposeView`，`dispatchDraw` 里把子 View 画进半分辨率 Bitmap）：

- 结构可用：嵌套 composition 正常出画，dock 位置正确，`LocalDockInset` 之外的状态也都对（内边距需要在外层补 `statusBarsPadding`，因为 `WindowInsets` 不跨 View 边界）。
- **但捕获出来的图缺内容**：导出的 `cap.png`（630×1334）只有文字与纯色块，**所有照片是黑的**。原因明确——Coil 解码的是 **hardware Bitmap**，`Canvas.drawBitmap` 在软件画布上不支持硬件位图，照片被静默跳过。
- 对 DayTale 这种照片墙应用，"软件画布截图"这条路等于废掉：除非全量改用软件位图解码（内存翻倍、滚动掉帧），不可接受。

### 10.3 修订后的可选路线

| 方案 | 做法 | 代价 / 风险 |
| --- | --- | --- |
| **D. PixelCopy（GPU 抓帧）** | 每帧 `PixelCopy.request(window, rect, bitmap)` 抓页面区域，再对位图做模糊 | 异步 1–2 帧延迟；抓的是整窗，**会把玻璃自己也抓进去**（自反馈），需要额外手段把 dock 区域排除 |
| **E. 硬件画布 + RenderNode + RenderEffect** | 玻璃改用 `AndroidView`，在 View 的 `onDraw` 里对页面 RenderNode 上 `RenderEffect(Blur)` 后 `drawRenderNode` | 只在硬件画布成立，能同时拿到模糊与折射；难点是要拿到"页面"这一层的 RenderNode（`View.getRenderNode` 非公开 API，需 `updateDisplayListIfDirty` + 反射或自建 `RenderNode` 树） |
| **F. SurfaceControl / 双 Surface** | 页面单独一层 Surface，玻璃层用 `SurfaceControl` 的 blur（Android 12+ `setBackgroundBlurRadius`） | 系统级模糊最省电、最稳；但要重排窗口层级，Compose 单窗口架构要大改，Dialog 场景另算 |

**建议顺序**：E → D → F。E 与 fnmusic 的结构最接近（View + RenderNode + RenderEffect），且天然规避软件位图与 Compose 图层两个坑；D 作为"E 拿不到 RenderNode"时的兜底；F 只在 E/D 都不成立时考虑。

### 10.4 已回滚

原型代码（`GlassHostView.kt`、`BitmapBackdrop.kt`、`GlassSurface`/`GlassBackdropHost` 改动）已全部回滚，工作区仅保留本文档。`./gradlew :app:assembleRelease` 回到可构建状态。

## 11. 最终落地：RecordEffect 在层上，裁剪在主机坐标里

原型阶段（§10）走的「平移重放」路线已放弃。三条实测结论取代了它：

1. `RenderNode` 重放**忽略画布的 `translate`**，也忽略重放之后才改的 `layer.topLeft`；
2. 重放之后设置的 `layer.renderEffect` **不生效**，必须在 `recordInternal` 之前就在层上；
3. `GraphicsLayer.record(...)` 的直接调用不会把 `scope.drawContent()` 画进层里，
   只有库里的 `recordLayer(node, layer, size)` 会（它复用调用方的 draw context）。

所以现在的结构是：

- `GlassBackdropHost` 只录**一份**页面快照，在 `SideEffect` 里把 `BlurEffect`
  挂在 `backdrop.graphicsLayer` 上（早于每一帧的录制，因此一定生效）；
- 每个 `GlassSurface` 只登记**几何**（`GlassPatch`：坐标 + Shape + 期望半径）；
- `Modifier.glassPatches` 在 content 槽里、chrome 之前，用主机坐标把快照按每个
  形状 `clipPath` 后 `drawLayer` —— 不需要任何平移，对齐天然正确；
- veil 与 rim 仍由 surface 自己画，落在霜面之上，图标再之上。

代价与已知边界：一屏一次全屏录制 + 每个 surface 一次带裁剪的重放；模糊半径全屏统一
（取订阅者最大值，dock 与碟片的 6/5dp 差异视为可忽略）；`TileMode.Clamp` 会让
胶囊边缘的模糊向内拖影，靠 rim 遮住。尚未接入折射（AGSL），`GlassSettings.agslFailed`
仍挂在旧的 `DrawBackdropModifier` 链上。
