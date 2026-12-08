package top.luckysuxin.daytale.feature.common

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewmodel.compose.viewModel
import top.luckysuxin.daytale.DayTaleApplication
import top.luckysuxin.daytale.app.AppContainer

/** The process-wide container, reached the same way from every screen. */
@Composable
fun appContainer(): AppContainer {
    val context = LocalContext.current
    return remember(context) {
        (context.applicationContext as DayTaleApplication).container
    }
}

/**
 * ViewModels take the container in their constructor; this keeps the wiring in
 * one place instead of a factory class per screen.
 */
@Composable
inline fun <reified T : ViewModel> containerViewModel(
    key: String? = null,
    crossinline create: (AppContainer) -> T,
): T {
    val container = appContainer()
    val factory = remember(container) {
        object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <VM : ViewModel> create(modelClass: Class<VM>): VM =
                create(container) as VM
        }
    }
    return viewModel(key = key, factory = factory)
}
