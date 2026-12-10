package top.luckysuxin.daytale.core.update

import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import kotlin.coroutines.coroutineContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request

/**
 * Downloads an APK into the app's external files directory.
 *
 * Not `cacheDir`: the system is free to evict a cache entry between the download
 * and the moment the user taps 安装, and `external-files` is also what the
 * FileProvider path in `res/xml/file_paths.xml` points at.
 *
 * A partial file is kept as `<name>.part` and resumed with a `Range` request on
 * the next attempt; it is only renamed once its SHA-256 matches the manifest, so
 * an interrupted download can never reach the installer.
 */
class ApkDownloader(
    private val http: OkHttpClient,
    private val directory: File,
) {

    /**
     * The download, under the same name the browser would save it as.
     *
     * The server names it (`DayTale-Android-release-2.0.20.apk`); the fallback
     * keeps an install talking to an older Worker working. The name is treated
     * as untrusted: one path segment, nothing a filesystem would reinterpret.
     */
    fun apk(release: AppRelease): File = File(directory, apkName(release))

    private fun apkName(release: AppRelease): String {
        val offered = release.fileName?.substringAfterLast('/')?.takeIf { name ->
            name.endsWith(".apk") && name.all { it.isLetterOrDigit() || it in "._-" }
        }
        return offered ?: "DayTale-Android-release-${release.versionName}.apk"
    }

    /** A fully downloaded and verified build from an earlier session, if it survived. */
    fun cached(release: AppRelease): File? {
        val file = apk(release)
        if (!file.isFile || file.length() != release.size) return null
        return file.takeIf { sha256(it).equals(release.sha256, ignoreCase = true) }
    }

    suspend fun download(release: AppRelease, onProgress: (Long, Long) -> Unit): File =
        withContext(Dispatchers.IO) {
            directory.mkdirs()
            val target = apk(release)
            val part = File(directory, "${target.name}.part")

            fun commit(): File {
                target.delete()
                if (!part.renameTo(target)) {
                    part.copyTo(target, overwrite = true)
                    part.delete()
                }
                return target
            }

            // The previous run may have finished the bytes but died before the
            // rename (installer prompt, process kill). Don't fetch 27 MB twice.
            if (part.isFile && part.length() == release.size) {
                if (sha256(part).equals(release.sha256, ignoreCase = true)) return@withContext commit()
                part.delete()
            }
            if (part.isFile && part.length() > release.size) part.delete()

            val offset = if (part.isFile) part.length() else 0L
            val request = Request.Builder()
                .url(release.url)
                .apply { if (offset > 0) header("Range", "bytes=$offset-") }
                .build()

            val response = try {
                http.newCall(request).execute()
            } catch (_: java.io.IOException) {
                throw UpdateException("网络中断，请检查网络后重试。")
            }

            response.use { result ->
                // 200 on a resume means the server ignored the range: start clean.
                val resumed = result.code == 206
                if (result.code != 200 && result.code != 206) {
                    throw UpdateException("下载失败（${result.code}）。")
                }
                val body = result.body ?: throw UpdateException("下载失败，请稍后重试。")
                var written = if (resumed) offset else 0L

                FileOutputStream(part, resumed).use { out ->
                    body.byteStream().use { input ->
                        val buffer = ByteArray(64 * 1024)
                        while (true) {
                            coroutineContext.ensureActive()
                            val read = input.read(buffer)
                            if (read < 0) break
                            out.write(buffer, 0, read)
                            written += read
                            onProgress(written, release.size)
                        }
                    }
                }

                if (release.size > 0 && written != release.size) {
                    // Keep the part file: the next attempt resumes from here.
                    throw UpdateException("下载不完整，请重试。")
                }
            }

            if (!sha256(part).equals(release.sha256, ignoreCase = true)) {
                part.delete()
                throw UpdateException("安装包校验失败，请重新下载。")
            }

            commit()
        }

    private fun sha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buffer = ByteArray(64 * 1024)
            while (true) {
                val read = input.read(buffer)
                if (read < 0) break
                digest.update(buffer, 0, read)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }
}
