package top.luckysuxin.daytale.design

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.util.LruCache
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.produceState
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import top.luckysuxin.daytale.DayTaleApplication

/**
 * A photo that lives on this phone, either a MediaStore URI or a copied file in
 * `DayTaleLibrary/`. Thumbnails come from the system decoder and are kept in a
 * small in-memory cache; nothing is written to disk, because the source already
 * is local.
 */
@Composable
fun LocalPhoto(
    uri: String?,
    localFile: String?,
    width: Dp,
    modifier: Modifier = Modifier,
    contentScale: ContentScale = ContentScale.Crop,
    background: Color = DayTaleColors.Raised,
    onIntrinsicSize: ((width: Int, height: Int) -> Unit)? = null,
) {
    val context = LocalContext.current
    val container = (context.applicationContext as DayTaleApplication).container
    val targetPx = with(LocalDensity.current) { width.roundToPx() }
    val key = localFile ?: uri
    var attempted by remember(key, targetPx) { mutableStateOf(false) }
    val bitmap by produceState<Bitmap?>(null, key, targetPx) {
        value = when {
            key == null -> null
            else -> thumbCache.get(thumbKey(key, targetPx)) ?: run {
                val loaded = if (localFile != null) {
                    decodeFile(container.media.libraryFile(localFile).absolutePath, targetPx)
                } else {
                    container.media.thumbnail(Uri.parse(uri), targetPx)
                }
                loaded?.also { thumbCache.put(thumbKey(key, targetPx), it) }
            }
        }
        attempted = true
    }

    // The decoded file is the authority on its own shape; a caller that frames by
    // metadata (the reel) listens to this instead of trusting a stale column.
    if (onIntrinsicSize != null) {
        androidx.compose.runtime.LaunchedEffect(bitmap) {
            bitmap?.let { onIntrinsicSize(it.width, it.height) }
        }
    }

    Box(modifier = modifier.background(background), contentAlignment = Alignment.Center) {
        bitmap?.let {
            Image(
                bitmap = it.asImageBitmap(),
                contentDescription = null,
                modifier = Modifier.fillMaxSize(),
                contentScale = contentScale,
            )
        } ?: run {
            if (attempted && key != null) {
                // A revoked grant or a moved file leaves the row without pixels;
                // say so instead of showing an unexplained empty tile (`PRD §7.3-5`).
                Text(
                    text = "不可访问",
                    style = MaterialTheme.typography.labelSmall,
                    color = DayTaleColors.Muted,
                )
            }
        }
    }
}

private fun thumbKey(key: String, targetPx: Int) = "$key@$targetPx"

private fun decodeFile(path: String, targetPx: Int): Bitmap? = runCatching {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(path, bounds)
    var sample = 1
    while (bounds.outWidth / (sample * 2) >= targetPx) sample *= 2
    BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = sample })
}.getOrNull()

/** Small on purpose: grid thumbnails only, the viewer decodes at full size. */
private val thumbCache = object : LruCache<String, Bitmap>(24 * 1024) {
    override fun sizeOf(key: String, value: Bitmap): Int = value.byteCount / 1024
}
