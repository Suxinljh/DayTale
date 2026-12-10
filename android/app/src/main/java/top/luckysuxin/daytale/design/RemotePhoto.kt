package top.luckysuxin.daytale.design

import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import top.luckysuxin.daytale.DayTaleApplication
import top.luckysuxin.daytale.core.networking.ImageVariant

/**
 * A cloud image with the app's own cache behind it. Deliberately not Coil: the
 * disk key has to be `{accountId}_{path}` so a re-signed URL is a hit
 * (`Technical-Spec §10.2`), and that rule belongs to us, not a library.
 *
 * When an [assetId] is known the view is keyed by it, not by the URL: a re-sign
 * must not blank the picture. A failed load asks [AccessUrlStore] for one fresh
 * signature and retries once, which is exactly the budget the iOS viewer allows.
 */
@Composable
fun RemotePhoto(
    url: String?,
    width: Dp,
    modifier: Modifier = Modifier,
    assetId: String? = null,
    variant: ImageVariant = ImageVariant.THUMBNAIL,
    contentScale: ContentScale = ContentScale.Crop,
    background: Color = DayTaleColors.Raised,
    onIntrinsicSize: ((width: Int, height: Int) -> Unit)? = null,
) {
    val context = LocalContext.current
    val container = (context.applicationContext as DayTaleApplication).container
    val pipeline = container.images
    val targetPx = with(LocalDensity.current) { width.roundToPx() }
    val resolved = assetId?.let { container.accessUrls.url(it, variant, url) } ?: url
    val identity = assetId ?: resolved

    val bitmap by produceState<Bitmap?>(initialValue = null, identity, targetPx) {
        var target = resolved
        var loaded = target?.let { pipeline.load(it, targetPx) }
        if (loaded == null && assetId != null) {
            target = container.accessUrls.refresh(assetId, variant) ?: target
            loaded = target?.let { pipeline.load(it, targetPx) }
        }
        value = loaded
    }

    // Same contract as `LocalPhoto`: the frame learns the shape it is actually
    // painting, so a row with no recorded dimensions still ends up right.
    if (onIntrinsicSize != null) {
        androidx.compose.runtime.LaunchedEffect(bitmap) {
            bitmap?.let { onIntrinsicSize(it.width, it.height) }
        }
    }

    Box(modifier = modifier.background(background)) {
        bitmap?.let {
            Image(
                bitmap = it.asImageBitmap(),
                contentDescription = null,
                modifier = Modifier.fillMaxSize(),
                contentScale = contentScale,
            )
        }
    }
}
