package com.cramtool.app.ui.plan

import android.Manifest
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.background
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.layout.Box
import com.cramtool.app.calendar.DeviceCalendar

/** 請求日曆讀寫權限；回傳啟動函式 */
@Composable
fun rememberCalendarPermission(onResult: (Boolean) -> Unit): () -> Unit {
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { r ->
        onResult(r.values.all { it })
    }
    return { launcher.launch(arrayOf(Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR)) }
}

@Composable
fun CalendarPickerDialog(calendars: List<DeviceCalendar>, current: Long, onDismiss: () -> Unit, onPick: (DeviceCalendar) -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("選擇要同步的日曆") },
        text = {
            if (calendars.isEmpty()) {
                Text("手機上找不到可寫入的日曆。請先在手機「設定 → 帳戶」登入 Google 帳號，並開啟日曆同步。")
            } else LazyColumn(Modifier.heightIn(max = 400.dp)) {
                items(calendars, key = { it.id }) { c ->
                    Row(
                        Modifier.fillMaxWidth().clickable { onPick(c) }.padding(vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        RadioButton(c.id == current, onClick = { onPick(c) })
                        Box(Modifier.size(12.dp).background(Color(c.color or 0xFF000000.toInt()), CircleShape))
                        Column(Modifier.padding(start = 10.dp)) {
                            Text(c.name)
                            Text(c.account + if (c.isGoogle) "（Google）" else "", style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { Text("取消") } },
    )
}
