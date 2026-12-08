package top.luckysuxin.daytale.core.auth

import kotlinx.serialization.SerializationException
import kotlinx.serialization.Serializable
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.encodeToString
import top.luckysuxin.daytale.core.model.AccountDeletionAck
import top.luckysuxin.daytale.core.model.AccountDeletionBody
import top.luckysuxin.daytale.core.model.AuthUser
import top.luckysuxin.daytale.core.model.PasswordState
import top.luckysuxin.daytale.core.model.SettingsPayload
import top.luckysuxin.daytale.core.model.SessionPayload
import top.luckysuxin.daytale.core.model.SignInResponse
import top.luckysuxin.daytale.core.networking.ApiClient
import top.luckysuxin.daytale.core.networking.ApiException
import top.luckysuxin.daytale.core.networking.RawResponse

/**
 * Better Auth REST calls made directly, ported from `AuthService.swift`.
 *
 * Only the flows the app needs: password sign-in, OTP send, OTP verify, session
 * restore, and the two password endpoints behind the settings screen. Sign-up is
 * merged into OTP sign-in on the server (`/sign-up/email` is disabled), so an
 * unknown address registers on the first successful code (Sign PRD V1.1).
 */
class AuthService(private val client: ApiClient) {

    suspend fun signInWithPassword(email: String, password: String): AuthResult =
        result(client.performRaw("POST", "/api/auth/sign-in/email", json(SignInBody(email, password))))

    suspend fun sendEmailCode(email: String) {
        client.performRaw(
            "POST",
            "/api/auth/email-otp/send-verification-otp",
            json(SendCodeBody(email, type = "sign-in")),
        )
    }

    suspend fun signInWithCode(email: String, code: String): AuthResult =
        result(client.performRaw("POST", "/api/auth/sign-in/email-otp", json(VerifyCodeBody(email, code))))

    /** Nil when the token is absent or no longer valid. */
    suspend fun currentSession(): SessionPayload? {
        val response = client.performRaw("GET", "/api/auth/get-session")
        if (response.body.isEmpty() || response.body == "null") return null
        return try {
            client.json.decodeFromString<SessionPayload?>(response.body)
        } catch (error: SerializationException) {
            throw ApiException.Decoding(error)
        }
    }

    suspend fun security(): Boolean = client.get<PasswordState>("/api/settings/security").passwordSet

    suspend fun photoLayout(): String = client.get<SettingsPayload>("/api/settings").photoLayout

    suspend fun setPassword(newPassword: String) {
        client.post<NewPasswordBody, PasswordState>(
            "/api/settings/password",
            NewPasswordBody(newPassword),
        )
    }

    suspend fun changePassword(currentPassword: String, newPassword: String) {
        client.post<ChangePasswordBody, PasswordState>(
            "/api/settings/password/change",
            ChangePasswordBody(currentPassword, newPassword),
        )
    }

    /**
     * Account deletion (Play policy, `PRD §6.6`). The confirmation phrase is a
     * literal the server also checks; the password is the identity proof.
     */
    suspend fun deleteAccount(password: String) {
        client.post<AccountDeletionBody, AccountDeletionAck>(
            "/api/account/delete",
            AccountDeletionBody(confirmation = "注销账号", password = password),
        )
    }

    // MARK: - Internals

    private inline fun <reified T> json(value: T): String = client.json.encodeToString(value)

    /**
     * The bearer plugin echoes the signed session token in `set-auth-token`
     * whenever a session is issued; the body also carries `token`, which is the
     * raw form and the simpler one to persist.
     */
    private fun result(response: RawResponse): AuthResult {
        val body = try {
            client.json.decodeFromString<SignInResponse>(response.body)
        } catch (_: SerializationException) {
            null
        }
        val headerToken = response.header("set-auth-token")
        val chosen = body?.token?.takeIf { it.isNotEmpty() } ?: headerToken
        val token = chosen?.takeIf { it.isNotEmpty() }
            ?: throw ApiException.Server(
                status = response.status,
                code = "UNAUTHENTICATED",
                message = "登录未完成，请重试。",
            )
        return AuthResult(token = token, user = body?.user)
    }
}

data class AuthResult(val token: String, val user: AuthUser?)

@Serializable
private data class SignInBody(val email: String, val password: String)

@Serializable
private data class SendCodeBody(val email: String, val type: String)

@Serializable
private data class VerifyCodeBody(val email: String, val otp: String)

@Serializable
private data class NewPasswordBody(val newPassword: String)

@Serializable
private data class ChangePasswordBody(val currentPassword: String, val newPassword: String)
