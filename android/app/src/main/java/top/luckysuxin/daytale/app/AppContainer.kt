package top.luckysuxin.daytale.app

import android.content.Context
import top.luckysuxin.daytale.BuildConfig
import top.luckysuxin.daytale.core.auth.AuthService
import top.luckysuxin.daytale.core.auth.SessionManager
import top.luckysuxin.daytale.core.auth.TokenStore
import top.luckysuxin.daytale.core.networking.ApiClient

/**
 * Manual dependency container, the counterpart of `AppModel`'s `init`.
 *
 * Hand-wired on purpose: one process, one graph, and no annotation processor in
 * the build until Room needs one anyway. If the graph outgrows this file the
 * switch to Hilt is mechanical.
 */
class AppContainer(context: Context) {

    val client = ApiClient(BuildConfig.API_BASE_URL)

    private val tokenStore = TokenStore(context)
    private val auth = AuthService(client)

    val session = SessionManager(tokenStore, auth, client)

    /** Legal pages are served by the Web app, the same text App Review reads. */
    fun legalUrl(path: String): String = "${BuildConfig.API_BASE_URL.trimEnd('/')}/$path"
}
