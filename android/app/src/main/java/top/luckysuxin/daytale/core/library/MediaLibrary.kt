package top.luckysuxin.daytale.core.library

import android.Manifest
import android.content.ContentResolver
import android.content.ContentUris
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.util.Size
import androidx.core.content.ContextCompat
import java.io.File
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * The one place that answers "may we read the gallery, and what is in it"
 * (`PhotoLibrary.swift`).
 *
 * Android's three-way state is not the same shape as iOS's: on API 34+ the user
 * can grant access to *selected* photos only, which maps to [Access.PARTIAL] and
 * must render what is readable instead of failing.
 */
class MediaLibrary(private val context: Context) {

    enum class Access {
        NOT_DETERMINED,
        FULL,
        /** API 34+ "selected photos" grant: readable, but not everything. */
        PARTIAL,
        DENIED,
        ;

        val canRead: Boolean get() = this == FULL || this == PARTIAL
    }

    data class MediaImage(
        val uri: Uri,
        val name: String,
        val width: Int,
        val height: Int,
        val capturedAt: Long?,
    )

    fun access(): Access {
        val fine = ContextCompat.checkSelfPermission(
            context,
            if (Build.VERSION.SDK_INT >= 33) Manifest.permission.READ_MEDIA_IMAGES
            else Manifest.permission.READ_EXTERNAL_STORAGE,
        ) == PackageManager.PERMISSION_GRANTED
        if (fine) return Access.FULL
        if (Build.VERSION.SDK_INT >= 34) {
            val selected = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED,
            ) == PackageManager.PERMISSION_GRANTED
            if (selected) return Access.PARTIAL
        }
        // "Never asked" has to be knowable on every API level, not just pre-33:
        // the screens auto-request the dialog on first open, and a refusal must
        // not trigger it again. The flag is written when the dialog closes.
        return if (neverAsked()) Access.NOT_DETERMINED else Access.DENIED
    }

    /**
     * Photos only, newest first, capped: the picker is a picker, not an archive
     * (3000 mirrors `LibraryPickerView.fetchLimit`).
     */
    suspend fun images(limit: Int = FETCH_LIMIT): List<MediaImage> = withContext(Dispatchers.IO) {
        val projection = arrayOf(
            MediaStore.Images.Media._ID,
            MediaStore.Images.Media.DISPLAY_NAME,
            MediaStore.Images.Media.WIDTH,
            MediaStore.Images.Media.HEIGHT,
            MediaStore.Images.Media.DATE_TAKEN,
            MediaStore.Images.Media.DATE_ADDED,
        )
        val collection = MediaStore.Images.Media.EXTERNAL_CONTENT_URI
        val sort = "${MediaStore.Images.Media.DATE_TAKEN} DESC"
        val images = ArrayList<MediaImage>(minOf(limit, 512))
        runCatching {
            context.contentResolver.query(collection, projection, null, null, sort)?.use { cursor ->
                val idColumn = cursor.getColumnIndexOrThrow(MediaStore.Images.Media._ID)
                val nameColumn = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DISPLAY_NAME)
                val widthColumn = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.WIDTH)
                val heightColumn = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.HEIGHT)
                val takenColumn = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_TAKEN)
                val addedColumn = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_ADDED)
                while (cursor.moveToNext() && images.size < limit) {
                    val id = cursor.getLong(idColumn)
                    val taken = cursor.getLong(takenColumn).takeIf { it > 0 }
                        ?: (cursor.getLong(addedColumn) * 1000L)
                    images += MediaImage(
                        uri = ContentUris.withAppendedId(collection, id),
                        name = cursor.getString(nameColumn) ?: "photo",
                        width = cursor.getInt(widthColumn),
                        height = cursor.getInt(heightColumn),
                        capturedAt = taken,
                    )
                }
            }
        }
        images
    }

    /** `loadThumbnail` is the system's own decoder and is cheap enough for a grid. */
    suspend fun thumbnail(uri: Uri, sizePx: Int): Bitmap? = withContext(Dispatchers.IO) {
        runCatching {
            context.contentResolver.loadThumbnail(uri, Size(sizePx, sizePx), null)
        }.getOrNull()
    }

    suspend fun exists(uri: Uri): Boolean = withContext(Dispatchers.IO) {
        runCatching {
            context.contentResolver.query(
                uri,
                arrayOf(MediaStore.Images.Media._ID),
                null,
                null,
                null,
            )?.use { it.moveToFirst() } ?: false
        }.getOrDefault(false)
    }

    /**
     * Copies picked bytes into `filesDir/DayTaleLibrary/` and returns the file
     * name. Only the downgraded path does this: a granted MediaStore pick stays
     * an identifier, so creating a moment costs no bytes (`PRD §4.1`).
     */
    suspend fun copyIntoLibrary(uri: Uri, filename: String): String? =
        withContext(Dispatchers.IO) {
            runCatching {
                val extension = filename.substringAfterLast('.', "jpg").ifEmpty { "jpg" }
                val name = "${UUID.randomUUID()}.$extension"
                val directory = libraryDirectory()
                directory.mkdirs()
                val target = File(directory, name)
                context.contentResolver.openInputStream(uri)?.use { input ->
                    target.outputStream().use { output -> input.copyTo(output) }
                } ?: return@runCatching null
                name
            }.getOrNull()
        }

    fun libraryFile(name: String): File = File(libraryDirectory(), name)

    fun deleteLibraryFile(name: String?) {
        if (name.isNullOrEmpty()) return
        runCatching { File(libraryDirectory(), name).delete() }
    }

    fun libraryDirectory(): File = File(context.filesDir, LIBRARY_DIR)

    fun resolver(): ContentResolver = context.contentResolver

    private fun neverAsked(): Boolean =
        !context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(ASKED, false)

    fun markAsked() {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(ASKED, true)
            .apply()
    }

    companion object {
        const val FETCH_LIMIT = 3000
        const val LIBRARY_DIR = "DayTaleLibrary"
        private const val PREFS = "daytale.permissions"
        private const val ASKED = "media_asked"
    }
}
