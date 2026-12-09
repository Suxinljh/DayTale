package top.luckysuxin.daytale.glass.backdrop.internal

import android.graphics.BlurMaskFilter
import androidx.compose.ui.graphics.Paint
import top.luckysuxin.daytale.glass.backdrop.RuntimeShader
import top.luckysuxin.daytale.glass.backdrop.asAndroidRuntimeShader

// Compose 1.7 exposes the framework Paint as a member (`asFrameworkPaint()`)
// instead of the newer `nativePaint` extension; both return the same object.
internal fun Paint.blur(radius: Float) {
    this.asFrameworkPaint().maskFilter =
        if (radius > 0f) BlurMaskFilter(radius, BlurMaskFilter.Blur.NORMAL)
        else null
}

internal fun Paint.setRuntimeShader(runtimeShader: RuntimeShader?) {
    this.asFrameworkPaint().shader = runtimeShader?.asAndroidRuntimeShader()
}
