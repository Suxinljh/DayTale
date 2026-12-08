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
import top.luckysuxin.daytale.feature.imports.ImportScreen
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
    data class Create(val album: AlbumSummary) : Route
}

@Composable
fun AlbumsTab(modifier: Modifier = Modifier, onImmersiveChange: (Boolean) -> Unit = {}) {
    var stack by remember { mutableStateOf<List<Route>>(listOf(Route.Albums)) }

    fun push(route: Route) {
        stack = stack + route
    }

    fun pop() {
        if (stack.size > 1) stack = stack.dropLast(1)
    }

    BackHandler(enabled = stack.size > 1) { pop() }

    LaunchedEffect(stack.size) { onImmersiveChange(stack.size > 1) }
    DisposableEffect(Unit) { onDispose { onImmersiveChange(false) } }

    when (val route = stack.last()) {
        Route.Albums -> AlbumsScreen(
            onOpenAlbum = { push(Route.Timeline(it)) },
            modifier = modifier,
        )
        is Route.Timeline -> TimelineScreen(
            album = route.album,
            onBack = ::pop,
            onOpenLocal = { push(Route.LocalMoment(it)) },
            onOpenCloud = { push(Route.CloudMoment(it)) },
            onCreate = { push(Route.Create(route.album)) },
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
            modifier = modifier,
        )
        is Route.Create -> ImportScreen(
            albumId = route.album.id,
            onCancel = ::pop,
            onCreated = {
                // The new moment is already in Room, so the timeline below shows
                // it as soon as we pop back.
                pop()
                push(Route.LocalMoment(it))
            },
            modifier = modifier,
        )
    }
}
