package top.luckysuxin.daytale.core.support

import java.io.File
import kotlinx.serialization.KSerializer
import kotlinx.serialization.json.Json

/**
 * Last successful list payloads on disk, so a cold network shows what the user
 * last saw instead of an error screen (`OfflineCache.swift`).
 *
 * Only metadata is cached; the images have their own disk cache. Every read
 * reports when the snapshot was taken so the UI can say it is stale.
 */
class OfflineCache(private val directory: File, private val json: Json) {

    data class Snapshot<T>(val value: T, val savedAt: Long)

    fun <T> save(key: String, value: T, serializer: KSerializer<T>) {
        runCatching {
            directory.mkdirs()
            File(directory, "$key.json").writeText(json.encodeToString(serializer, value))
        }
    }

    fun <T> load(key: String, serializer: KSerializer<T>): Snapshot<T>? = runCatching {
        val file = File(directory, "$key.json")
        if (!file.exists()) return null
        val value = json.decodeFromString(serializer, file.readText())
        Snapshot(value, file.lastModified())
    }.getOrNull()

    fun clear() {
        runCatching { directory.deleteRecursively() }
    }
}
