package top.luckysuxin.daytale.glass

import android.os.Build
import android.util.Log
import top.luckysuxin.daytale.glass.backdrop.internal.RoundedRectRefractionWithDispersionShaderString
import top.luckysuxin.daytale.glass.backdrop.RuntimeShader
import top.luckysuxin.daytale.glass.backdrop.isRuntimeShaderSupported

/**
 * Compiles the dispersion shader once so the first visible glass frame does not pay
 * for AGSL compilation.
 *
 * Only the dispersion variant: it is the one the app ships with, and compiling both
 * would double the warm-up for a shader nothing draws. Blocking — call it off the
 * main thread, after the first frame. Returns false when the device cannot run it,
 * in which case the tier is permanently capped at [GlassTier.Frosted].
 */
fun prewarmRefraction(): Boolean {
    if (GlassSettings.agslFailed) return false
    if (!isRuntimeShaderSupported() || Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
        return false
    }
    return try {
        // Constructing is compiling; the shader is thrown away on purpose.
        RuntimeShader(RoundedRectRefractionWithDispersionShaderString)
        true
    } catch (t: Throwable) {
        Log.w("Glass", "refraction shader unavailable, staying at Frosted", t)
        GlassSettings.onRefractionFailure()
        false
    }
}
