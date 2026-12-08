package top.luckysuxin.daytale.core.backup

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.net.Uri
import androidx.exifinterface.media.ExifInterface
import java.io.File
import java.io.FileOutputStream
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import top.luckysuxin.daytale.core.db.PhotoRef

/**
 * Turns a local reference into the two files a backup uploads: the original
 * bytes (converted to JPEG when the camera produced HEIC/AVIF, which the web
 * cannot display everywhere) and a thumbnail. Everything lands in
 * `filesDir/staging`, deliberately not the cache directory, so a killed process
 * resumes instead of losing work (`Technical-Spec §9.1`).
 */
class ImageNormalizer(private val context: Context) {

    data class Prepared(
        val filename: String,
        val mimeType: String,
        val bytes: File,
        val width: Int,
        val height: Int,
        val thumbnail: File?,
        val thumbnailWidth: Int,
        val thumbnailHeight: Int,
    )

    class Failure(message: String) : Exception(message)

    suspend fun prepare(ref: PhotoRef, index: Int): Prepared = withContext(Dispatchers.IO) {
        val staging = File(context.filesDir, "staging").apply { mkdirs() }
        if (openSource(ref) == null) throw Failure("照片已不在本机")

        val mime = detectMime(ref)
        val passthrough = mime == "image/jpeg" || mime == "image/png" || mime == "image/webp"

        val (bytes, width, height) = if (passthrough) {
            val raw = openSource(ref)!!.use { it.readBytes() }
            if (raw.isEmpty()) throw Failure("照片读取为空")
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(raw, 0, raw.size, bounds)
            val ext = when (mime) {
                "image/png" -> "png"
                "image/webp" -> "webp"
                else -> "jpg"
            }
            val file = File(staging, "$index-${ref.refId}.$ext")
            file.writeBytes(raw)
            Triple(file, bounds.outWidth, bounds.outHeight)
        } else {
            // HEIC/HEIF/AVIF (and anything else Android can decode): re-encode,
            // which also bakes the orientation in so every client agrees.
            val bitmap = decode(ref)
            val file = File(staging, "$index-${ref.refId}.jpg")
            FileOutputStream(file).use { out ->
                bitmap.compress(Bitmap.CompressFormat.JPEG, 92, out)
            }
            copyTakenAt(ref, file)
            val size = Pair(bitmap.width, bitmap.height)
            bitmap.recycle()
            Triple(file, size.first, size.second)
        }

        if (width <= 0 || height <= 0) throw Failure("无法读取照片尺寸")

        val thumb = makeThumbnail(ref, staging, index)
        Prepared(
            filename = "photo-${index + 1}.${bytes.extension}",
            mimeType = if (bytes.extension == "jpg") "image/jpeg" else mime,
            bytes = bytes,
            width = width,
            height = height,
            thumbnail = thumb?.first,
            thumbnailWidth = thumb?.second ?: 0,
            thumbnailHeight = thumb?.third ?: 0,
        )
    }

    /** Called once an asset reaches DONE; a leftover staging file is a leak. */
    fun discard(prepared: Prepared) {
        prepared.bytes.delete()
        prepared.thumbnail?.delete()
    }

    private fun openSource(ref: PhotoRef): java.io.InputStream? {
        val uri = ref.mediaUri
        if (uri != null) {
            runCatching { context.contentResolver.openInputStream(Uri.parse(uri)) }
                .getOrNull()
                ?.let { return it }
        }
        val name = ref.localFile ?: return null
        val file = File(File(context.filesDir, "DayTaleLibrary"), name)
        return if (file.exists()) file.inputStream() else null
    }

    private fun detectMime(ref: PhotoRef): String {
        ref.mediaUri?.let { uri ->
            runCatching { context.contentResolver.getType(Uri.parse(uri)) }
                .getOrNull()
                ?.let { return it }
        }
        return when ((ref.localFile ?: "").substringAfterLast('.').lowercase()) {
            "png" -> "image/png"
            "webp" -> "image/webp"
            "heic" -> "image/heic"
            "heif" -> "image/heif"
            "avif" -> "image/avif"
            else -> "image/jpeg"
        }
    }

    /**
     * Bytes in memory first: `ImageDecoder` takes a source whose lifetime it
     * owns, and a MediaStore stream that outlives the call leaks a descriptor.
     */
    private fun decode(ref: PhotoRef): Bitmap {
        val raw = openSource(ref)?.use { it.readBytes() } ?: throw Failure("照片读取失败")
        return runCatching {
            ImageDecoder.decodeBitmap(ImageDecoder.createSource(java.nio.ByteBuffer.wrap(raw))) {
                    decoder, _, _ ->
                decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            }
        }.getOrElse {
            BitmapFactory.decodeByteArray(raw, 0, raw.size)
                ?: throw Failure("照片格式无法识别")
        }
    }

    private fun copyTakenAt(ref: PhotoRef, target: File) {
        val source = openSource(ref) ?: return
        runCatching {
            source.use { stream ->
                val from = ExifInterface(stream)
                val taken = from.getAttribute(ExifInterface.TAG_DATETIME_ORIGINAL)
                val coordinates = FloatArray(2)
                val hasCoordinates = from.getLatLong(coordinates)
                val to = ExifInterface(target.absolutePath)
                taken?.let { to.setAttribute(ExifInterface.TAG_DATETIME_ORIGINAL, it) }
                // The bitmap was decoded with orientation applied, so the pixels
                // are upright; leaving the source's tag would rotate them twice.
                to.setAttribute(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL.toString())
                if (hasCoordinates) {
                    to.setLatLong(coordinates[0].toDouble(), coordinates[1].toDouble())
                }
                to.saveAttributes()
            }
        }
    }

    /**
     * Longest side 1600 px, JPEG q0.8 — the size the CDN thumbnails use.
     *
     * Decoded through `ImageDecoder` rather than `BitmapFactory` so HEIC decodes
     * and the EXIF/HEIF orientation is applied: a portrait photo taken sideways
     * must not get a landscape thumbnail.
     */
    private fun makeThumbnail(
        ref: PhotoRef,
        staging: File,
        index: Int,
    ): Triple<File, Int, Int>? = runCatching {
        val raw = openSource(ref)?.use { it.readBytes() } ?: return@runCatching null
        val bitmap = runCatching {
            ImageDecoder.decodeBitmap(ImageDecoder.createSource(java.nio.ByteBuffer.wrap(raw))) {
                    decoder, info, _ ->
                decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                val longest = maxOf(info.size.width, info.size.height)
                if (longest > THUMBNAIL_LONGEST) {
                    val scale = THUMBNAIL_LONGEST.toFloat() / longest
                    decoder.setTargetSize(
                        (info.size.width * scale).toInt().coerceAtLeast(1),
                        (info.size.height * scale).toInt().coerceAtLeast(1),
                    )
                }
            }
        }.getOrElse {
            val options = BitmapFactory.Options().apply { inSampleSize = 2 }
            BitmapFactory.decodeByteArray(raw, 0, raw.size, options)
                ?: return@runCatching null
        }
        val file = File(staging, "$index-${ref.refId}-thumb.jpg")
        FileOutputStream(file).use { bitmap.compress(Bitmap.CompressFormat.JPEG, 80, it) }
        val size = Pair(bitmap.width, bitmap.height)
        bitmap.recycle()
        Triple(file, size.first, size.second)
    }.getOrNull()

    private companion object {
        const val THUMBNAIL_LONGEST = 1600
    }
}
