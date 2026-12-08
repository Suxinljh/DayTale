package top.luckysuxin.daytale.feature.common

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import top.luckysuxin.daytale.design.BrandFontFamily
import top.luckysuxin.daytale.design.DayTaleColors

@Composable
fun SplashScreen(modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .fillMaxSize()
            .background(DayTaleColors.Paper),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = "DayTale",
                fontFamily = BrandFontFamily,
                fontWeight = FontWeight.Bold,
                fontSize = 34.sp,
                color = DayTaleColors.Ink,
            )
            CircularProgressIndicator(
                modifier = Modifier.size(20.dp),
                color = DayTaleColors.Muted,
                strokeWidth = 2.dp,
            )
        }
    }
}
