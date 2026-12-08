package top.luckysuxin.daytale.feature.main

import android.content.res.Configuration

import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.List
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.launch
import top.luckysuxin.daytale.BuildConfig
import top.luckysuxin.daytale.core.backup.AutoBackupEngine
import top.luckysuxin.daytale.core.auth.SessionManager
import top.luckysuxin.daytale.core.model.AuthUser
import top.luckysuxin.daytale.design.BackupSwitchRow
import top.luckysuxin.daytale.design.BrandFontFamily
import top.luckysuxin.daytale.design.DayTaleDimens
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.design.DayTaleShapes
import top.luckysuxin.daytale.design.EmptyState
import top.luckysuxin.daytale.design.GlassDisc
import top.luckysuxin.daytale.design.LinkRow
import top.luckysuxin.daytale.design.SectionHeader
import top.luckysuxin.daytale.feature.albums.AlbumsTab
import top.luckysuxin.daytale.feature.common.appContainer
import top.luckysuxin.daytale.feature.featured.FeaturedTab
import top.luckysuxin.daytale.feature.settings.SettingsTab

private data class Tab(val label: String, val icon: ImageVector)

private val Tabs = listOf(
    Tab("精选", Icons.Filled.Star),
    Tab("相册", Icons.Filled.List),
    Tab("设置", Icons.Filled.Settings),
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
 * from a floating capsule — translucent charcoal, bright top rim, content
 * scrolling behind it — instead of Material's edge-to-edge grey slab.
 */
@Composable
private fun GlassDock(selection: Int, onSelect: (Int) -> Unit) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(horizontal = 28.dp)
            .padding(bottom = 10.dp, top = 6.dp),
        contentAlignment = Alignment.Center,
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(64.dp)
                .clip(CircleShape)
                .background(
                    Brush.verticalGradient(
                        listOf(Color(0xF21C1C1E), Color(0xF2181818)),
                    ),
                )
                .border(
                    width = 0.8.dp,
                    brush = Brush.verticalGradient(
                        listOf(Color.White.copy(alpha = 0.14f), Color.White.copy(alpha = 0.03f)),
                    ),
                    shape = CircleShape,
                )
                .padding(horizontal = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Tabs.forEachIndexed { index, tab ->
                val selected = selection == index
                val tint = if (selected) DayTaleColors.Accent else DayTaleColors.Muted
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .clip(CircleShape)
                        .clickable { onSelect(index) },
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                ) {
                    Icon(
                        imageVector = tab.icon,
                        contentDescription = tab.label,
                        tint = tint,
                        modifier = Modifier.size(22.dp),
                    )
                    Text(
                        text = tab.label,
                        fontSize = 10.sp,
                        fontWeight = if (selected) FontWeight.Medium else FontWeight.Normal,
                        color = tint,
                    )
                }
            }
        }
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
            val selected = selection == index
            Column(
                modifier = Modifier
                    .clip(DayTaleShapes.control)
                    .clickable { onSelect(index) }
                    .padding(horizontal = 10.dp, vertical = 8.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                Icon(
                    imageVector = tab.icon,
                    contentDescription = tab.label,
                    tint = if (selected) DayTaleColors.Accent else DayTaleColors.Muted,
                    modifier = Modifier.size(22.dp),
                )
                Text(
                    text = tab.label,
                    fontSize = 10.sp,
                    color = if (selected) DayTaleColors.Accent else DayTaleColors.Muted,
                )
            }
        }
    }
}

