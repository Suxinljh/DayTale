package top.luckysuxin.daytale.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import top.luckysuxin.daytale.app.AppContainer
import top.luckysuxin.daytale.core.auth.SessionManager
import top.luckysuxin.daytale.design.DayTaleColors
import top.luckysuxin.daytale.feature.common.SplashScreen
import top.luckysuxin.daytale.feature.main.MainScreen
import top.luckysuxin.daytale.feature.password.PasswordGateScreen
import top.luckysuxin.daytale.feature.signin.SignInScreen
import top.luckysuxin.daytale.glass.GlassSettings

/**
 * Root switch, ported from `RootView.swift`: splash while the stored token is
 * checked, then either sign-in or the three tabs. The password gate sits on top
 * of the tabs because it is not a screen the user can navigate away from.
 */
@Composable
fun DayTaleApp(container: AppContainer) {
    val session = container.session
    val phase by session.phase.collectAsStateWithLifecycle()
    val passwordSet by session.passwordSet.collectAsStateWithLifecycle()

    LaunchedEffect(Unit) { session.bootstrap() }

    // The stored switch is the single writer of `GlassSettings.enabled`, so every
    // surface — tabs, viewer, sheets — flips together the moment it changes.
    val glassEnabled by container.glassPrefs.enabled.collectAsStateWithLifecycle(initialValue = true)
    LaunchedEffect(glassEnabled) { GlassSettings.enabled = glassEnabled }

    // The pump is per-account: bind on sign-in, unbind on sign-out. Without this
    // the backup engine never starts and "自动备份" silently does nothing.
    LaunchedEffect(phase) {
        container.bindAccount((phase as? SessionManager.Phase.SignedIn)?.user?.id)
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(DayTaleColors.Paper),
    ) {
        when (val current = phase) {
            SessionManager.Phase.Loading -> SplashScreen()

            SessionManager.Phase.SignedOut -> SignInScreen(
                session = session,
                legalUrl = container::legalUrl,
            )

            is SessionManager.Phase.SignedIn -> MainScreen(
                session = session,
                user = current.user,
            )
        }

        // First sign-in by email code leaves the account without a password.
        // Deletion only accepts a password, so this gate is not skippable.
        if (phase is SessionManager.Phase.SignedIn && passwordSet == false) {
            PasswordGateScreen(session = session, modifier = Modifier.fillMaxSize())
        }
    }
}
