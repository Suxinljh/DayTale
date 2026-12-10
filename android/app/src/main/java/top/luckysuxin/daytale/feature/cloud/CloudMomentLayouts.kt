package top.luckysuxin.daytale.feature.cloud

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import top.luckysuxin.daytale.core.model.PhotoAsset
import top.luckysuxin.daytale.design.PhotoFilmStrip
import top.luckysuxin.daytale.design.PhotoMasonryGrid
import top.luckysuxin.daytale.design.PhotoSelectionMark
import top.luckysuxin.daytale.design.RemotePhoto
import top.luckysuxin.daytale.design.photoAspect

/**
 * A cloud moment's photos in the two shared silhouettes (`PhotoLayouts`).
 *
 * The layouts themselves — stagger, snap, focus, pinch — live in `design/` so
 * the phone-only page draws the same grid; these functions only say how a
 * cloud asset fills a tile.
 */
@Composable
fun CloudPhotoGrid(
    assets: List<PhotoAsset>,
    onOpen: (Int) -> Unit,
) {
    PhotoMasonryGrid(
        count = assets.size,
        key = { index -> assets[index].id },
        aspect = { index -> assets[index].aspect() },
        contentPadding = PaddingValues(start = 2.dp, end = 2.dp, top = 12.dp, bottom = 24.dp),
        horizontalSpacing = 2.dp,
        verticalSpacing = 2.dp,
    ) { index ->
        RemotePhoto(
            url = assets[index].thumbnailUrl,
            width = 160.dp,
            modifier = Modifier
                .fillMaxSize()
                .clickable { onOpen(index) },
            contentScale = ContentScale.Crop,
        )
    }
}

/** The film row, cloud flavour: the frame is the signed thumbnail, whole. */
@Composable
fun CloudPhotoFilm(
    assets: List<PhotoAsset>,
    selecting: Boolean = false,
    selected: Set<String> = emptySet(),
    onOpen: (Int) -> Unit,
) {
    PhotoFilmStrip(
        count = assets.size,
        key = { index -> assets[index].id },
        aspect = { index -> assets[index].aspect() },
        onTap = onOpen,
    ) { index, width, _ ->
        val asset = assets[index]
        RemotePhoto(
            url = asset.thumbnailUrl,
            width = width,
            modifier = Modifier.fillMaxSize(),
            contentScale = ContentScale.Fit,
            background = Color.Black,
        )
        if (selecting) {
            PhotoSelectionMark(
                picked = selected.contains(asset.id),
                modifier = Modifier.fillMaxSize(),
            )
        }
    }
}

/** Width over height, clamped so a panorama cannot take the whole row. */
internal fun PhotoAsset.aspect(): Float = photoAspect(width, height)
