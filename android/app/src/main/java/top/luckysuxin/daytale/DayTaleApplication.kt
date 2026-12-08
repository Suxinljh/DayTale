package top.luckysuxin.daytale

import android.app.Application
import top.luckysuxin.daytale.app.AppContainer

class DayTaleApplication : Application() {

    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
    }
}
