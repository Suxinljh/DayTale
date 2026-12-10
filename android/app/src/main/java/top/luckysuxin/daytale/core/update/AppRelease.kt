package top.luckysuxin.daytale.core.update

import kotlinx.serialization.Serializable
import kotlinx.serialization.Transient

/**
 * One published build, as `GET /app/latest` reports it (`worker/routes/releases.ts`).
 *
 * `sha256` is not advisory: the downloader refuses to hand an APK to the
 * installer unless the bytes it wrote hash to this value, which is what makes a
 * truncated download a retry instead of a broken install.
 */
@Serializable
data class AppRelease(
    val versionCode: Int,
    val versionName: String,
    val notes: String? = null,
    val size: Long = 0L,
    val sha256: String,
    val url: String,
    val publishedAt: Long = 0L,
    /** What to call the file on disk; old servers do not send one (see [ApkDownloader.apk]). */
    val fileName: String? = null,
    /** Set by [UpdateCenter] when this build came off the beta channel; not on the wire. */
    @Transient val isBeta: Boolean = false,
)

/** A failure the user can act on (retry, or allow installs); never a stack trace. */
class UpdateException(message: String) : Exception(message)
