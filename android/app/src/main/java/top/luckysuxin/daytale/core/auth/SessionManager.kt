package top.luckysuxin.daytale.core.auth

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import top.luckysuxin.daytale.core.model.AuthUser
import top.luckysuxin.daytale.core.networking.ApiClient
import top.luckysuxin.daytale.core.networking.ApiException

/**
 * The single owner of the bearer token's lifetime, ported from `AppModel.swift`.
 * Screens read [phase]; they never touch the token store.
 */
class SessionManager(
    private val tokenStore: TokenStore,
    private val auth: AuthService,
    private val client: ApiClient,
) {

    sealed interface Phase {
        data object Loading : Phase
        data object SignedOut : Phase
        data class SignedIn(val user: AuthUser) : Phase
    }

    private val _phase = MutableStateFlow<Phase>(Phase.Loading)
    val phase: StateFlow<Phase> = _phase.asStateFlow()

    /** Null until `/api/settings/security` answers. False blocks sign-out and deletion. */
    private val _passwordSet = MutableStateFlow<Boolean?>(null)
    val passwordSet: StateFlow<Boolean?> = _passwordSet.asStateFlow()

    private val bootstrapLock = Mutex()
    private var bootstrapped = false

    /**
     * Restores a stored token and validates it against `/api/auth/get-session`.
     * An invalid token is dropped, not retried. Idempotent: the root composable
     * may call this again after a configuration change.
     */
    suspend fun bootstrap() = bootstrapLock.withLock {
        if (bootstrapped) return@withLock
        bootstrapped = true

        val token = tokenStore.read()
        if (token.isNullOrEmpty()) {
            _phase.value = Phase.SignedOut
            return@withLock
        }

        client.token = token
        try {
            val session = auth.currentSession()
            val user = session?.user
            if (user != null) {
                enter(user)
            } else {
                // The stored token no longer maps to a live session.
                signOut()
            }
        } catch (_: ApiException.Unauthorized) {
            signOut()
        } catch (error: Exception) {
            // Offline launch: keep the token so the next launch can retry, but the
            // UI needs a session to render, so show the sign-in screen.
            if (top.luckysuxin.daytale.BuildConfig.DEBUG) {
                android.util.Log.w("DayTaleSession", "bootstrap failed", error)
            }
            _phase.value = Phase.SignedOut
        }
    }

    // MARK: - Auth actions

    suspend fun signInWithPassword(email: String, password: String) {
        complete(auth.signInWithPassword(email.trim(), password))
    }

    suspend fun requestCode(email: String) {
        auth.sendEmailCode(email.trim())
    }

    suspend fun signInWithCode(email: String, code: String) {
        complete(auth.signInWithCode(email.trim(), code.trim()))
    }

    fun signOut() {
        tokenStore.clear()
        client.token = null
        _passwordSet.value = null
        _phase.value = Phase.SignedOut
    }

    /** Re-reads whether the signed-in account has a password credential. */
    suspend fun refreshPasswordState() {
        if (_phase.value !is Phase.SignedIn) {
            _passwordSet.value = null
            return
        }
        _passwordSet.value = runCatching { auth.security() }.getOrNull() ?: _passwordSet.value
    }

    suspend fun setPassword(newPassword: String) {
        auth.setPassword(newPassword)
        _passwordSet.value = true
    }

    suspend fun changePassword(currentPassword: String, newPassword: String) {
        auth.changePassword(currentPassword, newPassword)
        _passwordSet.value = true
    }

    /**
     * Deletes the account, then everything that belongs to it. The server is the
     * authority: local cleanup only runs once the request succeeded, so a failed
     * deletion never destroys the phone's copies.
     */
    suspend fun deleteAccount(password: String, purgeLocal: suspend () -> Unit) {
        auth.deleteAccount(password)
        purgeLocal()
        signOut()
    }

    // MARK: - Internals

    private suspend fun complete(result: AuthResult) {
        tokenStore.save(result.token)
        client.token = result.token

        val user = result.user ?: runCatching { auth.currentSession()?.user }.getOrNull()
        if (user == null) {
            // The token exists but the profile could not be read; rather than show
            // a half-empty account, keep the user signed out.
            tokenStore.clear()
            client.token = null
            throw ApiException.Server(401, "UNAUTHENTICATED", "无法读取账号信息，请重新登录。")
        }
        enter(user)
    }

    private suspend fun enter(user: AuthUser) {
        _phase.value = Phase.SignedIn(user)
        refreshPasswordState()
    }
}
