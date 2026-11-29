package com.cramtool.app.ui.plan

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.cramtool.app.calendar.DeviceCalendar
import com.cramtool.app.ui.cramApp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** Google 日曆同步設定：授權、選日曆、是否顯示 Google 日曆行程 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CalendarSettingsScreen(onBack: () -> Unit) {
    val app = cramApp()
    val sync = app.calendarSync
    val settings = app.settings
    var refresh by remember { mutableIntStateOf(0) }
    val granted = remember(refresh) { sync.hasPermission() }
    val calendars by produceState(emptyList<DeviceCalendar>(), refresh) { value = withContext(Dispatchers.IO) { sync.writableCalendars() } }
    val calId by settings.calendarId.collectAsState()
    val showEvents by settings.showDeviceEvents.collectAsState()
    var picking by remember { mutableStateOf(false) }
    val request = rememberCalendarPermission { refresh++ }

    Scaffold(topBar = {
        TopAppBar(title = { Text("Google 日曆同步") }, navigationIcon = { IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "返回") } })
    }) { pad ->
        Column(Modifier.fillMaxSize().padding(pad).verticalScroll(rememberScrollState())) {
            Text(
                "CramTool 會把你勾選「同步到日曆」的計畫寫進手機上的日曆。選擇 Google 帳號的日曆，系統就會自動同步到 Google 日曆（電腦、其他裝置都看得到），也能使用 Google 日曆的提醒通知。\n\n" +
                    "同步是單向的：在 App 修改或刪除計畫，日曆會跟著更新；在 Google 日曆直接修改則不會改回 App。",
                style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(16.dp),
            )
            if (!granted) {
                Button(onClick = request, modifier = Modifier.padding(horizontal = 16.dp)) { Text("允許 CramTool 存取日曆") }
                Text("只會在你開啟同步時讀寫日曆。", style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(16.dp))
            } else {
                val cur = calendars.firstOrNull { it.id == calId }
                ListItem(
                    headlineContent = { Text("同步到哪個日曆") },
                    supportingContent = { Text(cur?.let { "${it.name}（${it.account}）" } ?: "尚未選擇，點此選擇") },
                    modifier = Modifier.clickable { picking = true },
                )
                ListItem(
                    headlineContent = { Text("在月曆中顯示 Google 日曆行程") },
                    supportingContent = { Text("上課、其他考試等原本的行程會以空心圓點顯示（唯讀）") },
                    trailingContent = { Switch(showEvents, onCheckedChange = { settings.setShowDeviceEvents(it) }) },
                    modifier = Modifier.clickable { settings.setShowDeviceEvents(!showEvents) },
                )
            }
        }
    }
    if (picking) CalendarPickerDialog(calendars, calId, onDismiss = { picking = false }) { settings.setCalendarId(it.id); picking = false }
}
