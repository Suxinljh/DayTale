package top.luckysuxin.daytale.feature.albums

import androidx.activity.compose.BackHandler
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import top.luckysuxin.daytale.core.model.AlbumSummary
import top.luckysuxin.daytale.core.model.MomentSummary
import top.luckysuxin.daytale.feature.cloud.CloudMomentScreen
import top.luckysuxin.daytale.feature.imports.AddMomentSheet
import top.luckysuxin.daytale.feature.moment.LocalMomentScreen
import top.luckysuxin.daytale.feature.timeline.TimelineScreen

/**
 * Navigation inside the Albums tab. A plain stack instead of Navigation-Compose:
 * the graph is four screens deep and every argument is already an in-memory
 * object, so a library would only add a serialization surface here.
 */
private sealed interface Route {
    data object Albums : Route
    data class Timeline(val album: AlbumSummary) : Route
    data class LocalMoment(val localId: String) : Route
    data class CloudMoment(val moment: MomentSummary) : Route
}

@Composable
fun AlbumsTab(modifier: Modifier = Modifier, onImmersiveChange: (Boolean) -> Unit = {}) {
    var stack by remember { mutableStateOf<List<Route>>(listOf(Route.Albums)) }
    // Bumped whenever a write lands elsewhere, so the wall and the timeline
    // refetch instead of showing the snapshot they were opened with.
    var reloadKey by remember { mutableStateOf(0) }
    // The album form is a half sheet over whatever is showing, so it no longer
    // owns a route: creating from the wall and renaming inside an album land on
    // the same overlay.
    var formOpen by remember { mutableStateOf(false) }
    var formAlbum by remember { mutableStateOf<AlbumSummary?>(null) }
    // The add-moment form is the same kind of overlay, holding the album it will
    // write into.
    var addMomentFor by remember { mutableStateOf<String?>(null) }

    fun push(route: Route) {
        stack = stack + route
    }

    fun pop() {
        if (stack.size > 1) stack = stack.dropLast(1)
    }

    BackHandler(enabled = stack.size > 1) { pop() }

    // The dock stays on the wall and on the moment list inside an album — both
    // are places you keep moving between, and losing the bar there forced a back
    // press to switch tabs. Deeper pages own the screen: the moment views and the
    // forms carry their own toolbars and full-bleed content.
    val keepDock = stack.size == 1 || (stack.size == 2 && stack.last() is Route.Timeline)
    LaunchedEffect(keepDock) { onImmersiveChange(!keepDock) }
    DisposableEffect(Unit) { onDispose { onImmersiveChange(false) } }

    when (val route = stack.last()) {
        Route.Albums -> AlbumsScreen(
            onOpenAlbum = { push(Route.Timeline(it)) },
            onCreateAlbum = {
                formAlbum = null
                formOpen = true
            },
            reloadKey = reloadKey,
            modifier = modifier,
        )
        is Route.Timeline -> TimelineScreen(
            album = route.album,
            reloadKey = reloadKey,
            onBack = ::pop,
            onOpenLocal = { push(Route.LocalMoment(it)) },
            onOpenCloud = { push(Route.CloudMoment(it)) },
            onCreate = { addMomentFor = route.album.id },
            onEditAlbum = {
                formAlbum = route.album
                formOpen = true
            },
            onAlbumDeleted = {
                reloadKey++
                stack = listOf(Route.Albums)
            },
            modifier = modifier,
        )
        is Route.LocalMoment -> LocalMomentScreen(
            localId = route.localId,
            onBack = ::pop,
            onDeleted = ::pop,
            modifier = modifier,
        )
        is Route.CloudMoment -> CloudMomentScreen(
            moment = route.moment,
            onBack = ::pop,
            onChanged = { reloadKey++ },
            onDeleted = {
                reloadKey++
                pop()
            },
            modifier = modifier,
        )
    }

    if (formOpen) {
        AlbumFormSheet(
            album = formAlbum,
            onDismiss = { formOpen = false },
            onSaved = {
                formOpen = false
                reloadKey++
            },
        )
    }

    addMomentFor?.let { albumId ->
        AddMomentSheet(
            albumId = albumId,
            onDismiss = { addMomentFor = null },
            onCreated = {
                // The new moment is already in Room, so the timeline below shows
                // it as soon as we pop back.
                addMomentFor = null
                reloadKey++
                push(Route.LocalMoment(it))
            },
        )
    }
}
