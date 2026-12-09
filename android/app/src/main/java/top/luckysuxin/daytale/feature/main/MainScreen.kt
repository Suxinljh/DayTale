package top.luckysuxin.daytale.feature.main

import android.content.res.Configuration
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import top.luckysuxin.daytale.core.auth.SessionManager
import top.luckysuxin.daytale.core.model.AuthUser
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleGlass
import top.luckysuxin.daytale.design.LocalDockInset
import top.luckysuxin.daytale.design.PhosphorIcons
import top.luckysuxin.daytale.feature.albums.AlbumsTab
import top.luckysuxin.daytale.feature.featured.FeaturedTab
import top.luckysuxin.daytale.feature.settings.SettingsTab
import top.luckysuxin.daytale.feature.common.appContainer
import top.luckysuxin.daytale.glass.GlassBackdropHost
import top.luckysuxin.daytale.glass.GlassSettings
import top.luckysuxin.daytale.glass.GlassSurface
import top.luckysuxin.daytale.glass.GlassTier

private data class Tab(
    val label: String,
    val icon: ImageVector,
    val selectedIcon: ImageVector,
)

private val Tabs = listOf(
    Tab("精选", PhosphorIcons.StarFour, PhosphorIcons.StarFourFill),
    Tab("相册", PhosphorIcons.Image, PhosphorIcons.ImageFill),
    Tab("设置", PhosphorIcons.GearSix, PhosphorIcons.GearSixFill),
)

/**
 * The three tabs from `MainTabView`. Featured and Albums are honest placeholders
 * until M2 brings the library in; Settings already owns the account section, so
 * signing out is reachable in this build.
 */
@Composable
fun MainScreen(
    session: SessionManager,
    user: AuthUser,
    modifier: Modifier = Modifier,
) {
    var selection by rememberSaveable { mutableIntStateOf(0) }
    // An album and everything under it are their own place: the tab bar yields
    // to them, as `toolbar(.hidden, for: .tabBar)` does on iOS.
    var chromeHidden by remember { mutableStateOf(false) }
    val passwordSet by session.passwordSet.collectAsStateWithLifecycle()
    // Landscape trades the bottom bar for the right-edge rail (`CompactTabRail`).
    val landscape = LocalConfiguration.current.orientation == Configuration.ORIENTATION_LANDSCAPE
    val dockVisible = !chromeHidden && !landscape

    // The bar floats over the page instead of owning a slice of it, so content can
    // run underneath and the glass has something to bend. Tabs read the measured
    // height to keep their last row reachable.
    var dockHeightPx by remember { mutableIntStateOf(0) }
    val dockInset: Dp = with(LocalDensity.current) {
        if (dockVisible) dockHeightPx.toDp() else 0.dp
    }

    // Every tab root now wears glass in its top bar — the dock plus the cloud badge,
    // the add/menu discs, the backup cloud on settings — so the featured tab is no
    // longer excluded: its badge was the one disc on screen that could not refract.
    // A pushed page reports `chromeHidden` and may run a host of its own, so the
    // capture stops there rather than being paid twice.
    val chromeTier = if (dockVisible) GlassSettings.resolve() else GlassTier.Flat

    // One quiet check per process, so the settings row can say 可更新 without the
    // page asking again. A failure here is not worth a banner: the user can ask
    // explicitly from 设置 → 检查更新, and that path does show the error.
    val container = appContainer()
    LaunchedEffect(Unit) {
        runCatching { container.updateCenter.refresh() }
    }

    CompositionLocalProvider(LocalDockInset provides dockInset) {
        GlassBackdropHost(
            modifier = modifier
                .fillMaxSize()
                .background(DayTaleColors.Paper),
            tier = chromeTier,
            backdropContent = {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .statusBarsPadding()
                        .padding(end = if (landscape && !chromeHidden) 76.dp else 0.dp),
                ) {
                    when (selection) {
                        0 -> FeaturedTab(onImmersiveChange = { chromeHidden = it })
                        1 -> AlbumsTab(onImmersiveChange = { chromeHidden = it })
                        else -> SettingsTab(
                            session = session,
                            user = user,
                            passwordSet = passwordSet,
                            onImmersiveChange = { chromeHidden = it },
                        )
                    }
                }
            },
            content = {
                if (dockVisible) {
                    GlassDock(
                        selection = selection,
                        onSelect = { selection = it },
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .onSizeChanged { dockHeightPx = it.height },
                    )
                }
                if (landscape && !chromeHidden) {
                    CompactTabRail(
                        selection = selection,
                        onSelect = { selection = it },
                        modifier = Modifier.align(Alignment.CenterEnd),
                    )
                }
            },
        )
    }
}

/**
 * The bottom dock. Three circular targets and a little padding either side, so
 * the bar is only as wide as its content. Glyphs are always the filled weight —
 * selection is carried by colour and a light disc, nothing else: no ripple, no
 * second pill behind the wipe, which used to read as two states at once.
 */
@Composable
private fun GlassDock(
    selection: Int,
    onSelect: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    // One physical pixel: dp stops being meaningful below this, and a fraction of
    // a dp would snap here anyway. On this screen it is roughly 0.3dp.
    val hairline = with(LocalDensity.current) { 1.toDp() }
    Box(
        modifier = modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(bottom = 4.dp),
        contentAlignment = Alignment.Center,
    ) {
        // The bar is glass: the grid or the reel runs underneath, and the pill
        // bends it. On the featured tab there is nothing under the bar, so this
        // paints the flat wash instead — same shape, same rim, no capture.
        // Its own lens numbers: the pill is 72dp tall, so it can carry a throw
        // twice the disc's before the outer ring folds through the centre.
        GlassSurface(
            shape = CircleShape,
            style = DayTaleGlass.dock,
            modifier = Modifier.padding(horizontal = hairline, vertical = hairline),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(hairline),
            ) {
                Tabs.forEachIndexed { index, tab ->
                    TabTarget(
                        tab = tab,
                        selected = selection == index,
                        onClick = { onSelect(index) },
                    )
                }
            }
        }
    }
}

/** One dock target: a light disc under the glyph when selected, and nothing else. */
@Composable
private fun TabTarget(
    tab: Tab,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val interaction = remember { MutableInteractionSource() }
    Box(
        modifier = modifier
            .size(72.dp)
            .clip(CircleShape)
            .clickable(
                interactionSource = interaction,
                indication = null,
                onClick = onClick,
            ),
        contentAlignment = Alignment.Center,
    ) {
        if (selected) {
            Box(
                modifier = Modifier
                    .size(64.dp)
                    .clip(CircleShape)
                    .background(DayTaleColors.Accent.copy(alpha = 0.18f)),
            )
        }
        Icon(
            imageVector = tab.selectedIcon,
            contentDescription = tab.label,
            tint = if (selected) DayTaleColors.Accent else DayTaleColors.Muted,
            modifier = Modifier.size(32.dp),
        )
    }
}

/**
 * The landscape rail from `CompactTabRail`: three icon-over-label targets on
 * the right edge, translucent so the page reads as one surface behind it.
 */
@Composable
private fun CompactTabRail(
    selection: Int,
    onSelect: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier
            .width(76.dp)
            .fillMaxHeight()
            .background(DayTaleColors.Raised.copy(alpha = 0.92f))
            .navigationBarsPadding()
            .padding(vertical = 12.dp),
        verticalArrangement = Arrangement.SpaceEvenly,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Tabs.forEachIndexed { index, tab ->
            TabTarget(
                tab = tab,
                selected = selection == index,
                onClick = { onSelect(index) },
                modifier = Modifier.size(48.dp),
            )
        }
    }
}

