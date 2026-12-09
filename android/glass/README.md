# :glass — vendored Liquid Glass engine

Liquid Glass（背景捕获 + 模糊 + AGSL 折射 + 解析高光）的本地模块。方案与排期见
`docs/prd/V2.0-Android/Glass-Plan.md`。

## 来源

- 上游：[Kyant0/AndroidLiquidGlass](https://github.com/Kyant0/AndroidLiquidGlass)，只取 `backdrop` 模块
- 提交：`e09a0cb`（2026-12-02），对应上游坐标 `io.github.kyant0:backdrop:2.0.2`
- 许可：Apache-2.0（保留原文件头；本目录为其衍生作品）
- 内联原因：上游 AAR 要求 `compileSdk 37`、Kotlin 2.4 元数据、并会传递拉起 Compose 1.13，
  与本仓库的 compileSdk 35 / Kotlin 2.2.21 / Compose 1.7.6 冲突。详见计划 §3–§4。

## 相对上游的改动（全部为适配，不改算法）

| # | 改动 | 原因 |
| --- | --- | --- |
| 1 | KMP `commonMain` / `androidMain` 合并为单一 Android 源集 | 本模块只有 Android 目标 |
| 2 | `expect` / `actual` 合并（`Platform.kt`、`RuntimeShader.kt`、`internal/RenderEffect.kt`、`internal/Paint.kt`），并把 `RuntimeShader` 接口并入 `RuntimeShader.kt` | 上游 `androidMain` 的同名文件会覆盖 `commonMain` 的接口声明 |
| 3 | 包名 `com.kyant.backdrop` → `top.luckysuxin.daytale.glass.backdrop` | 避免与将来真引入上游依赖时冲突 |
| 4 | 去掉 `io.github.kyant0:shapes`，删除 `RoundedRectangularShape` 分支 | 少一个 Kotlin 2.4 编译的依赖；DayTale 只用 `RoundedCornerShape` / `CircleShape` |
| 5 | `context(node: DelegatableNode)` 改为显式参数 | Kotlin 2.2 的 context parameters 仍是实验特性，不为它开全局编译开关 |
| 6 | `Paint.nativePaint` → `Paint.asFrameworkPaint()` | Compose 1.7 的桥接方式是接口成员，不是扩展属性 |
| 7 | `Color.toColorLong()` → `Color.value.toLong()` | 1.7 无该扩展；两者都是 64 位颜色打包 |
| 8 | `InverseLayerScope` 去掉 `blendMode` / `colorFilter` 的 override | 1.7 的 `GraphicsLayerScope` 没有这两个成员 |
| 9 | `obtainRuntimeShader()` 增加 API 33 显式检查 | lint 无法沿 `isRuntimeShaderSupported()` 的调用链推断 |
| 10 | 删掉 `@Language("AGSL")` 注解与 `org.jetbrains:annotations` 依赖 | 纯 IDE 提示，运行期无作用 |
| 11 | `lens()` 开头加 `if (!size.isSpecified) return` | effect 链在 attach 时就构建，此时还没绘制过、`size` 是 `Size.Unspecified`，`cornerRadii` 取 `minDimension` 会抛 `IllegalStateException`。首次绘制后 `DrawBackdropNode` 会重新 apply，折射不会缺席 |
| 12 | `GlassBackdropHost` 自己把所在窗口注册给 `GlassMonitor` | 查看器是 `Dialog`，是**独立窗口**；在 Activity 窗口上监听帧数据收不到它，运行时降档会永远不触发 |

## 已知边界

- API 33+ 才有 `RuntimeShader`：`lens()` 在低版本是空操作（不崩，退化为纯模糊）。
- API 31+ 才有 `RenderEffect`：`blur()` / `colorFilter()` 在 29–30 为空操作。
- `lens()` 只接受 `CornerBasedShape` / `AbsoluteRoundedCornerShape`，其它形状抛 `UnsupportedOperationException`。
- 高层封装在本模块内（M1 起）：`GlassTier` / `GlassSettings` / `GlassSurfaceStyle` /
  `GlassBackdropHost` / `GlassSurface` / `GlassDegradation` / `GlassMonitor` / `GlassPrewarm`。
  `backdrop/` 子目录才是上游内联代码，改上层时不要动它。
- `GlassBackdropHost` 在 `GlassTier.Flat` 时不挂 `Modifier.layerBackdrop`：没有消费者就不该付
  全屏捕获的代价（实测约 3ms/帧）。
- 降档只降不升，且进程内冷却 10 分钟；`GlassSettings.agslFailed` 一旦置位，本次进程内不再尝试
  折射——两者都是「宁可保守」的选择，恢复靠重启。策略常量在 `GlassDegradation.kt`：
  连续 3 个 30 帧窗口 jank > 10% 才降一档（单个开页过渡伪造不出来），60fps 固定预算。
- `GlassSettings.capForHardware(Frosted)` 是设备级静态上限（低内存机型），不受用户开关影响；
  `enabled` 才是用户开关，由 `core/support/GlassPreferences` 持久化。

## 维护

**不要跟随上游更新。** 需要时按上表重做一遍适配，并重跑：

```bash
./gradlew :glass:assembleDebug :glass:lintDebug :app:assembleDebug :app:lintDebug :app:testDebugUnitTest
```
