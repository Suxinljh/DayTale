package top.luckysuxin.daytale.core.model

import kotlinx.serialization.Serializable

/**
 * Mirrors `ios/DayTale/Core/Models/Models.swift` for the auth slice. Field names
 * are decoded verbatim from the Worker envelope, so this is the Kotlin
 * counterpart of the Zod contract in Technical-Spec §10.
 */
@Serializable
data class AuthUser(
    val id: String,
    val email: String,
    val name: String? = null,
)

/** `GET /api/auth/get-session` returns `{ session, user }` or a literal `null`. */
@Serializable
data class SessionPayload(
    val session: SessionInfo,
    val user: AuthUser,
)

@Serializable
data class SessionInfo(
    val id: String? = null,
    val expiresAt: String? = null,
)

/** Sign-in responses carry the raw session token in `token` (bearer plugin). */
@Serializable
data class SignInResponse(
    val token: String? = null,
    val user: AuthUser? = null,
    val redirect: Boolean? = null,
)

@Serializable
data class PasswordState(val passwordSet: Boolean)

@Serializable
data class PreferencesPayload(val photoLayout: String = "grid")
