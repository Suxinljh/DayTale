package top.luckysuxin.daytale.feature.moment

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Environment
import android.provider.MediaStore
import androidx.core.content.FileProvider
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Export helpers behind the viewer's four actions (`PhotoActions.swift`).
 *
 * Share goes through a real file with the photo's own name and extension, so the
 * receiving app gets the original bytes rather than a re-encoded copy. Save
 * inserts into the system gallery through MediaStore — on API 29+ the app owns
 * that insert and needs no storage permission.
 */
object PhotoExport {

    /**
     * Reads a local reference's bytes: the MediaStore stream when the pick kept
     * its identifier, otherwise the copy in `DayTaleLibrary/`. Used by share and
     * save so both hand over the original, never a thumbnail.
     */
    suspend fun localBytes(
        context: Context,
        mediaUri: String?,
        localFile: String?,
    ): ByteArray? = withContext(Dispatchers.IO) {
        runCatching {
            if (mediaUri != null) {
                context.contentResolver.openInputStream(Uri.parse(mediaUri))
                    ?.use { it.readBytes() }
            } else {
                localFile?.let { name ->
                    val file = File(File(context.filesDir, "DayTaleLibrary"), name)
                    if (file.exists()) file.readBytes() else null
                }
            }
        }.getOrNull()
    }

    fun mimeType(context: Context, mediaUri: String?, filename: String?): String {
        if (mediaUri != null) {
            runCatching {
                context.contentResolver.getType(Uri.parse(mediaUri))?.let { return it }
            }
        }
        return when (filename?.substringAfterLast('.', "")?.lowercase()) {
            "png" -> "image/png"
            "webp" -> "image/webp"
            "heic" -> "image/heic"
            "heif" -> "image/heif"
            "avif" -> "image/avif"
            else -> "image/jpeg"
        }
    }

    suspend fun temporaryFile(context: Context, data: ByteArray, filename: String): File? =
        withContext(Dispatchers.IO) {
            runCatching {
                val directory = File(context.cacheDir, "DayTaleShare").apply { mkdirs() }
                val safe = filename.ifBlank { "photo.jpg" }.replace('/', '_')
                File(directory, safe).apply { writeBytes(data) }
            }.getOrNull()
        }

    fun share(context: Context, file: File, mimeType: String) {
        runCatching {
            val uri: Uri = FileProvider.getUriForFile(
                context,
                "${context.packageName}.fileprovider",
                file,
            )
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = mimeType.ifBlank { "image/*" }
                putExtra(Intent.EXTRA_STREAM, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            context.startActivity(Intent.createChooser(intent, "分享照片"))
        }
    }

    /** Adds to the gallery, never reads it: the app only asks to write. */
    suspend fun saveToGallery(
        context: Context,
        data: ByteArray,
        filename: String,
        mimeType: String,
    ): Boolean = withContext(Dispatchers.IO) {
        runCatching {
            val resolver = context.contentResolver
            val values = ContentValues().apply {
                put(MediaStore.Images.Media.DISPLAY_NAME, filename.ifBlank { "DayTale.jpg" })
                put(MediaStore.Images.Media.MIME_TYPE, mimeType.ifBlank { "image/jpeg" })
                put(
                    MediaStore.Images.Media.RELATIVE_PATH,
                    "${Environment.DIRECTORY_PICTURES}/DayTale",
                )
                put(MediaStore.Images.Media.IS_PENDING, 1)
            }
            val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
                ?: return@runCatching false
            resolver.openOutputStream(uri)?.use { it.write(data) }
                ?: return@runCatching false
            values.clear()
            values.put(MediaStore.Images.Media.IS_PENDING, 0)
            resolver.update(uri, values, null, null)
            true
        }.getOrDefault(false)
    }
}
