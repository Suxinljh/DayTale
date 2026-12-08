package top.luckysuxin.daytale.core.networking

import kotlinx.serialization.Serializable

/**
 * Every business endpoint answers `{ data, meta? }` on success and
 * `{ error: { code, message, details } }` on failure (Technical-Spec §9–§10).
 */
@Serializable
data class ApiEnvelope<T>(
    val data: T,
    val meta: Meta? = null,
)

@Serializable
data class Meta(
    val nextCursor: String? = null,
    val totals: Totals? = null,
)

@Serializable
data class Totals(
    val albums: Int = 0,
    val moments: Int = 0,
    val photos: Int = 0,
)
