package top.luckysuxin.daytale

import android.app.ActivityManager
import android.app.Application
import top.luckysuxin.daytale.app.AppContainer
import top.luckysuxin.daytale.glass.GlassSettings
import top.luckysuxin.daytale.glass.GlassTier

class DayTaleApplication : Application() {

    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
        // A low-RAM device is a static verdict, decided once: no amount of free
        // memory later makes the refraction affordable, so don't wait for the frame
        // monitor to spend three seconds of jank proving it.
        val memory = getSystemService(ActivityManager::class.java)
        if (memory.isLowRamDevice || memory.memoryClass < 192) {
            GlassSettings.capForHardware(GlassTier.Frosted)
        }
    }
}
