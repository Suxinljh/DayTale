package top.luckysuxin.daytale.glass.backdrop.effects

import androidx.compose.ui.graphics.RenderEffect
import top.luckysuxin.daytale.glass.backdrop.BackdropEffectScope
import top.luckysuxin.daytale.glass.backdrop.RuntimeShader
import top.luckysuxin.daytale.glass.backdrop.internal.RuntimeShaderEffect
import top.luckysuxin.daytale.glass.backdrop.internal.chain
import top.luckysuxin.daytale.glass.backdrop.isRenderEffectSupported
import top.luckysuxin.daytale.glass.backdrop.isRuntimeShaderSupported
import kotlin.contracts.ExperimentalContracts

fun BackdropEffectScope.effect(effect: RenderEffect) {
    if (!isRenderEffectSupported()) return

    renderEffect = renderEffect.chain(effect)
}

@OptIn(ExperimentalContracts::class)
fun BackdropEffectScope.runtimeShaderEffect(
    key: String,
    shaderString: String,
    uniformShaderName: String,
    block: RuntimeShader.() -> Unit
) {
    if (!isRuntimeShaderSupported()) return

    val effect =
        RuntimeShaderEffect(
            runtimeShader = obtainRuntimeShader(key, shaderString).apply(block),
            uniformShaderName = uniformShaderName
        )
    renderEffect = renderEffect.chain(effect)
}
