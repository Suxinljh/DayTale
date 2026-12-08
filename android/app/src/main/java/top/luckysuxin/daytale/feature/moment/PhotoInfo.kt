package top.luckysuxin.daytale.feature.moment

import androidx.exifinterface.media.ExifInterface
import java.io.ByteArrayInputStream
import java.util.Locale
import top.luckysuxin.daytale.core.model.PhotoAsset
import top.luckysuxin.daytale.core.support.Format

/**
 * What the viewer can tell about a photo (`PhotoInfoSheet.swift`): the server
 * row's size and dimensions plus whatever EXIF still lives inside the original
 * bytes. A missing EXIF block is not a failure — the row already answered most
 * of it.
 */
data class PhotoInfo(
    val filename: String,
    val format: String,
    val byteSize: Long,
    val dimensions: String?,
    val capturedAt: String?,
    val device: String?,
    val lens: String?,
    val location: String?,
) {
    companion object {
        fun read(asset: PhotoAsset, data: ByteArray?): PhotoInfo {
            val base = PhotoInfo(
                filename = asset.filename,
                format = asset.mimeType.removePrefix("image/").uppercase(Locale.US),
                byteSize = asset.size,
                dimensions = dimensions(asset.width, asset.height),
                capturedAt = asset.takenAt?.let { Format.timestamp(it) },
                device = null,
                lens = null,
                location = null,
            )
            return base.withExif(data)
        }

        fun read(
            filename: String?,
            mimeType: String?,
            bytes: Long,
            width: Int?,
            height: Int?,
            capturedAt: Long?,
            data: ByteArray?,
        ): PhotoInfo {
            val name = filename ?: "本机照片"
            val base = PhotoInfo(
                filename = name,
                format = mimeType?.removePrefix("image/")?.uppercase(Locale.US)
                    ?: name.substringAfterLast('.', "").uppercase(Locale.US).ifEmpty { "未知" },
                byteSize = bytes,
                dimensions = dimensions(width, height),
                capturedAt = capturedAt?.let { Format.timestamp(it) },
                device = null,
                lens = null,
                location = null,
            )
            return base.withExif(data)
        }

        private fun dimensions(width: Int?, height: Int?): String? {
            if (width == null || height == null || width <= 0 || height <= 0) return null
            return "$width × $height"
        }
    }

    private fun withExif(data: ByteArray?): PhotoInfo {
        if (data == null || data.isEmpty()) return this
        return runCatching {
            val exif = ExifInterface(ByteArrayInputStream(data))
            val make = exif.getAttribute(ExifInterface.TAG_MAKE)
            val model = exif.getAttribute(ExifInterface.TAG_MODEL)
            val device = when {
                model == null -> null
                // `Make` is often repeated at the head of `Model`
                // ("Apple iPhone 17 Pro"), so only join when it is not.
                make == null -> model
                model.startsWith(make) -> model
                else -> "$make $model"
            }
            copy(
                format = extensionOf(data) ?: format,
                capturedAt = exif.getAttribute(ExifInterface.TAG_DATETIME_ORIGINAL)
                    ?.let(Format::exifDate) ?: capturedAt,
                device = device ?: this.device,
                lens = exif.getAttribute(ExifInterface.TAG_LENS_MODEL) ?: lens,
                location = location(exif) ?: location,
                dimensions = dimensions
                    ?: run {
                        val w = exif.getAttributeInt(ExifInterface.TAG_IMAGE_WIDTH, 0)
                        val h = exif.getAttributeInt(ExifInterface.TAG_IMAGE_LENGTH, 0)
                        if (w > 0 && h > 0) "$w × $h" else null
                    },
            )
        }.getOrDefault(this)
    }

    private fun extensionOf(data: ByteArray): String? {
        val head = data.copyOfRange(0, minOf(12, data.size))
        return when {
            head.size >= 3 && head[0] == 0xFF.toByte() && head[1] == 0xD8.toByte() -> "JPEG"
            head.size >= 8 && head[0] == 0x89.toByte() && head[1] == 0x50.toByte() -> "PNG"
            head.size >= 12 && String(head, 0, 4, Charsets.US_ASCII) == "RIFF" -> "WEBP"
            head.size >= 12 && String(head, 4, 4, Charsets.US_ASCII) == "ftyp" -> "HEIC"
            else -> null
        }
    }

    private fun location(exif: ExifInterface): String? = runCatching {
        val coordinates = FloatArray(2)
        if (!exif.getLatLong(coordinates)) return null
        val latitude = coordinates[0]
        val longitude = coordinates[1]
        val latRef = if (latitude >= 0) "N" else "S"
        val lonRef = if (longitude >= 0) "E" else "W"
        String.format(
            Locale.US,
            "%.5f°%s, %.5f°%s",
            kotlin.math.abs(latitude),
            latRef,
            kotlin.math.abs(longitude),
            lonRef,
        )
    }.getOrNull()
}
