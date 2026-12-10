package top.luckysuxin.daytale.design

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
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
 */
@Composable
fun rememberWindowNavigationBarInset(): Dp {
    val context = LocalContext.current
    val density = LocalDensity.current
    val decor = remember(context) { context.findActivity()?.window?.decorView }

    return remember(decor, density) {
        val px = decor
            ?.let { ViewCompat.getRootWindowInsets(it) }
            ?.getInsets(WindowInsetsCompat.Type.navigationBars())
            ?.bottom ?: 0
        with(density) { px.toDp() }
    }
}

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}
