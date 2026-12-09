package top.luckysuxin.daytale.app

import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import top.luckysuxin.daytale.DayTaleApplication
import top.luckysuxin.daytale.design.DayTaleTheme
import top.luckysuxin.daytale.glass.GlassMonitor
import top.luckysuxin.daytale.glass.prewarmRefraction
import top.luckysuxin.daytale.ui.DayTaleApp
import kotlin.concurrent.thread

class MainActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // The app is dark on purpose, so the bar icons stay light even when the
        // system itself is in light mode.
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
        )

        val container = (application as DayTaleApplication).container
        setContent {
            DayTaleTheme {
                DayTaleApp(container = container)
            }
        }

        // AGSL compiles on first use and that first compile costs tens of ms. Burn
        // it after the first frame, on a worker, so no visible glass pays for it.
        window.decorView.postOnAnimation {
            thread(name = "glass-prewarm", isDaemon = true) { prewarmRefraction() }
        }
    }

    override fun onDestroy() {
        // Listeners are per window and reference counted by the hosts; this is the
        // last net in case a host never got to dispose (process kept alive by a task).
        GlassMonitor.detachAll()
        super.onDestroy()
    }
}
