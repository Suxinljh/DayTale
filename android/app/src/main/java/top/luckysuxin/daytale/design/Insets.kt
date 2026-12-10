package top.luckysuxin.daytale.design

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.view.View
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameMillis
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

/**
 * The navigation-bar inset as the *activity* sees it.
 *
 * A dialog is its own window and, on several ROMs (MIUI / HyperOS among them),
 * never receives the inset dispatched to it: `WindowInsets.navigationBars` read
 * inside a dialog reports zero, so a bar padded by it lands on the gesture pill.
 * The activity sits under the same physical edge, so its inset is the honest
 * number — and it is also right for three-button navigation, where the bar is
 * much taller than the gesture area.
 *
 * The value is read again over the first few frames on purpose: a dialog composes
 * before its window has had an inset pass, and a number remembered at zero is
 * what put the viewer rail on the pill the first time.
 */
@Composable
fun rememberWindowNavigationBarInset(): Dp {
    val context = LocalContext.current
    val density = LocalDensity.current
    val decor = remember(context) { context.findActivity()?.window?.decorView }
    var px by remember(decor) { mutableIntStateOf(decor.navigationBarInsetPx()) }

    LaunchedEffect(decor) {
        repeat(12) {
            val value = decor.navigationBarInsetPx()
            if (value > px) px = value
            if (px > 0) return@LaunchedEffect
            withFrameMillis { }
        }
    }

    return with(density) { px.toDp() }
}

private fun View?.navigationBarInsetPx(): Int = this
    ?.let { ViewCompat.getRootWindowInsets(it) }
    ?.getInsets(WindowInsetsCompat.Type.navigationBars())
    ?.bottom ?: 0

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}
