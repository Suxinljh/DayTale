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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Scaffold
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import top.luckysuxin.daytale.core.auth.SessionManager
import top.luckysuxin.daytale.core.model.AuthUser
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.PhosphorIcons
import top.luckysuxin.daytale.feature.albums.AlbumsTab
import top.luckysuxin.daytale.feature.featured.FeaturedTab
import top.luckysuxin.daytale.feature.settings.SettingsTab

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

    Scaffold(
        modifier = modifier.fillMaxSize(),
        containerColor = DayTaleColors.Paper,
        bottomBar = {
            if (!chromeHidden && !landscape) {
                GlassDock(selection = selection, onSelect = { selection = it })
            }
        },
    ) { padding ->
        Box(modifier = Modifier.fillMaxSize().padding(padding)) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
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
            if (landscape && !chromeHidden) {
                CompactTabRail(
                    selection = selection,
                    onSelect = { selection = it },
                    modifier = Modifier.align(Alignment.CenterEnd),
                )
            }
        }
    }
}

/**
 * The bottom dock. Three circular targets and a little padding either side, so
 * the bar is only as wide as its content. Glyphs are always the filled weight —
 * selection is carried by colour and a light disc, nothing else: no ripple, no
 * second pill behind the wipe, which used to read as two states at once.
 */
@Composable
private fun GlassDock(selection: Int, onSelect: (Int) -> Unit) {
    // One physical pixel: dp stops being meaningful below this, and a fraction of
    // a dp would snap here anyway. On this screen it is roughly 0.3dp.
    val hairline = with(LocalDensity.current) { 1.toDp() }
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(bottom = 4.dp),
        contentAlignment = Alignment.Center,
    ) {
        Row(
            modifier = Modifier
                .clip(CircleShape)
                // A translucent wash, not a solid grey plate: white at low alpha
                // lets whatever the reel pushes under the bar show through, which
                // is the glass the reference asks for.
                .background(Color.White.copy(alpha = 0.07f))
                .padding(horizontal = hairline, vertical = hairline),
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

