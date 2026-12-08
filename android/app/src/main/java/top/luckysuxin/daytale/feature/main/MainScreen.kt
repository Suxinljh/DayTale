package top.luckysuxin.daytale.feature.main

import android.content.res.Configuration
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalConfiguration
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
 * The bottom dock. iOS gets a system glass bar; on Android the same read comes
 * from a floating capsule — one quiet fill, no rim, no gradient — because a
 * second plate plus a hairline read as a frame hanging behind the bar. Tabs are
 * icons only: the selected one switches to its fill weight and gets an inset
 * pill, which is the state the label used to carry.
 */
@Composable
private fun GlassDock(selection: Int, onSelect: (Int) -> Unit) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(horizontal = 28.dp)
            .padding(bottom = 12.dp, top = 6.dp),
        contentAlignment = Alignment.Center,
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(60.dp)
                .clip(CircleShape)
                .background(DayTaleColors.Card.copy(alpha = 0.9f))
                // 8dp of inner padding is what keeps the selected pill clear of
                // the bar's top and bottom edges.
                .padding(horizontal = 6.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Tabs.forEachIndexed { index, tab ->
                TabTarget(
                    tab = tab,
                    selected = selection == index,
                    onClick = { onSelect(index) },
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight(),
                )
            }
        }
    }
}

/** One dock target: the pill (when selected) sits behind an icon, nothing else. */
@Composable
private fun TabTarget(
    tab: Tab,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Box(
        modifier = modifier
            .clip(CircleShape)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        if (selected) {
            Box(
                modifier = Modifier
                    .size(42.dp)
                    .clip(CircleShape)
                    .background(DayTaleColors.Accent.copy(alpha = 0.16f)),
            )
        }
        Icon(
            imageVector = if (selected) tab.selectedIcon else tab.icon,
            contentDescription = tab.label,
            tint = if (selected) DayTaleColors.Accent else DayTaleColors.Muted,
            modifier = Modifier.size(22.dp),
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

