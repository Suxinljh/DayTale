package top.luckysuxin.daytale.app

import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import top.luckysuxin.daytale.DayTaleApplication
import top.luckysuxin.daytale.design.DayTaleTheme
import top.luckysuxin.daytale.ui.DayTaleApp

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
    }
}
