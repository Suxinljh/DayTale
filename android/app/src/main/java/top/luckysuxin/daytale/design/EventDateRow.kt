package top.luckysuxin.daytale.design

import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DatePickerDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier

/**
 * The tappable date row used by every form: label on the left, `YYYY-MM-DD` on
 * the right, a Material picker behind it. Kept here rather than in a screen so
 * album and moment forms cannot drift apart.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EventDateRow(
    dateText: String,
    selectedMillis: Long?,
    onPick: (Long) -> Unit,
    modifier: Modifier = Modifier,
    label: String = "日期",
    rim: Boolean = true,
) {
    var picking by remember { mutableStateOf(false) }

    DayTaleRowField(
        label = label,
        value = dateText,
        onClick = { picking = true },
        modifier = modifier,
        rim = rim,
    )

    if (picking) {
        val state = rememberDatePickerState(initialSelectedDateMillis = selectedMillis)
        DatePickerDialog(
            onDismissRequest = { picking = false },
            confirmButton = {
                TextButton(onClick = {
                    state.selectedDateMillis?.let(onPick)
                    picking = false
                }) { Text("确定", color = DayTaleColors.Accent) }
            },
            dismissButton = {
                TextButton(onClick = { picking = false }) {
                    Text("取消", color = DayTaleColors.Muted)
                }
            },
        ) {
            DatePicker(
                state = state,
                colors = DatePickerDefaults.colors(
                    containerColor = DayTaleColors.Raised,
                    titleContentColor = DayTaleColors.Ink,
                    headlineContentColor = DayTaleColors.Ink,
                    weekdayContentColor = DayTaleColors.Muted,
                    dayContentColor = DayTaleColors.Ink,
                    selectedDayContainerColor = DayTaleColors.Accent,
                ),
            )
        }
    }
}
