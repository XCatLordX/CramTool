package com.cramtool.app.ui.plan

import android.widget.Toast
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccessTime
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Link
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.cramtool.app.calendar.DeviceCalendar
import com.cramtool.app.data.LINK_BANK
import com.cramtool.app.data.LINK_NONE
import com.cramtool.app.data.LINK_NOTE
import com.cramtool.app.data.PLAN_DEADLINE
import com.cramtool.app.data.PLAN_EXAM
import com.cramtool.app.data.PLAN_STUDY
import com.cramtool.app.data.PlanEntity
import com.cramtool.app.data.planTypeLabel
import com.cramtool.app.ui.cramApp
import com.cramtool.app.ui.mainToast
import com.cramtool.app.ui.notes.ConfirmDeleteDialog
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

private val REMINDERS = listOf<Int?>(null, 60, 24 * 60, 3 * 24 * 60)
private fun reminderLabel(m: Int?) = when (m) { null -> "不提醒"; 60 -> "前 1 小時"; 24 * 60 -> "前 1 天"; else -> "前 ${m / 1440} 天" }

/** 新增（planId = null）或編輯學習計畫 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PlanEditScreen(planId: Long?, initialDate: LocalDate, onDone: () -> Unit) {
    val app = cramApp()
    val ctx = LocalContext.current
    val repo = app.plans
    val scope = rememberCoroutineScope()

    var loaded by rememberSaveable { mutableStateOf(planId == null) }
    var original by remember { mutableStateOf<PlanEntity?>(null) }
    var title by rememberSaveable { mutableStateOf("") }
    var type by rememberSaveable { mutableStateOf(PLAN_STUDY) }
    var date by rememberSaveable { mutableStateOf(initialDate.toEpochDay()) }
    var time by rememberSaveable { mutableStateOf<Int?>(null) }
    var note by rememberSaveable { mutableStateOf("") }
    var linkType by rememberSaveable { mutableStateOf(LINK_NONE) }
    var linkId by rememberSaveable { mutableStateOf<Long?>(null) }
    var reminder by rememberSaveable { mutableStateOf<Int?>(null) }
    var sync by rememberSaveable { mutableStateOf(false) }
    var done by rememberSaveable { mutableStateOf(false) }

    LaunchedEffect(planId) {
        if (planId != null && !loaded) {
            repo.get(planId)?.let { p ->
                original = p; title = p.title; type = p.type; date = p.date; time = p.timeMinutes; note = p.note
                linkType = p.linkType; linkId = p.linkId; reminder = p.reminderMinutes; sync = p.syncCalendar; done = p.done
            }
            loaded = true
        } else if (planId != null) original = repo.get(planId)
    }

    val banks by produceState(emptyList<Pair<Long, String>>()) { value = app.repository.getBanks().map { it.id to it.name } }
    val notes by produceState(emptyList<Pair<Long, String>>()) {
        value = withContext(Dispatchers.IO) { app.notes.searchNotes("").first().map { it.id to it.title } }
    }

    var pickDate by remember { mutableStateOf(false) }
    var pickTime by remember { mutableStateOf(false) }
    var linkMenu by remember { mutableStateOf(false) }
    var calendars by remember { mutableStateOf<List<DeviceCalendar>?>(null) }
    var confirmDelete by remember { mutableStateOf(false) }

    fun ensureCalendarThen(onReady: () -> Unit) {
        if (!app.calendarSync.hasPermission()) return
        if (app.settings.calendarId.value >= 0) { onReady(); return }
        scope.launch { calendars = withContext(Dispatchers.IO) { app.calendarSync.writableCalendars() } }
    }
    val requestPermission = rememberCalendarPermission { ok ->
        if (ok) ensureCalendarThen { sync = true }
        else Toast.makeText(ctx, "沒有日曆權限，無法同步到 Google 日曆", Toast.LENGTH_LONG).show()
    }

    fun save() {
        val t = title.trim()
        if (t.isEmpty()) { Toast.makeText(ctx, "請輸入標題", Toast.LENGTH_SHORT).show(); return }
        val p = (original ?: PlanEntity(title = t, date = date)).copy(
            title = t, type = type, date = date, timeMinutes = time, note = note.trim(),
            linkType = if (linkId == null) LINK_NONE else linkType, linkId = linkId,
            reminderMinutes = if (sync) reminder else null, syncCalendar = sync, done = done,
        )
        scope.launch {
            val (_, synced) = repo.save(p)
            if (synced == false) mainToast(ctx, "已儲存，但同步到日曆失敗（請檢查日曆權限與選擇的日曆）", long = true)
            else mainToast(ctx, if (synced == true) "已儲存並同步到日曆" else "已儲存")
            withContext(Dispatchers.Main) { onDone() }
        }
    }

    Scaffold(topBar = {
        TopAppBar(
            navigationIcon = { IconButton(onClick = onDone) { Icon(Icons.Default.Close, "取消") } },
            title = { Text(if (planId == null) "新增計畫" else "編輯計畫") },
            actions = { TextButton(onClick = ::save, enabled = loaded) { Text("儲存") } },
        )
    }) { pad ->
        Column(
            Modifier.fillMaxSize().padding(pad).consumeWindowInsets(pad).imePadding().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            OutlinedTextField(title, { title = it }, label = { Text("標題（例如：生物期中考、讀完 Ch40）") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(PLAN_EXAM, PLAN_DEADLINE, PLAN_STUDY).forEach { tp ->
                    FilterChip(type == tp, onClick = { type = tp }, label = { Text(planTypeLabel(tp)) })
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                AssistChip(onClick = { pickDate = true }, label = { Text(formatDate(LocalDate.ofEpochDay(date))) },
                    leadingIcon = { Icon(Icons.Default.CalendarMonth, null) })
                AssistChip(onClick = { pickTime = true }, label = { Text(time?.let { "%d:%02d".format(it / 60, it % 60) } ?: "全天") },
                    leadingIcon = { Icon(Icons.Default.AccessTime, null) })
                if (time != null) TextButton(onClick = { time = null }) { Text("改為全天") }
            }
            // 連結到題庫或筆記
            Box {
                val linkLabel = when (linkType) {
                    LINK_BANK -> banks.firstOrNull { it.first == linkId }?.let { "題庫：${it.second}" }
                    LINK_NOTE -> notes.firstOrNull { it.first == linkId }?.let { "筆記：${it.second}" }
                    else -> null
                } ?: "連結到題庫或筆記（選填）"
                AssistChip(onClick = { linkMenu = true }, label = { Text(linkLabel, maxLines = 1) }, leadingIcon = { Icon(Icons.Default.Link, null) })
                DropdownMenu(linkMenu, { linkMenu = false }) {
                    DropdownMenuItem(text = { Text("不連結") }, onClick = { linkMenu = false; linkType = LINK_NONE; linkId = null })
                    banks.forEach { (id, name) ->
                        DropdownMenuItem(text = { Text("題庫：$name") }, onClick = { linkMenu = false; linkType = LINK_BANK; linkId = id })
                    }
                    notes.forEach { (id, name) ->
                        DropdownMenuItem(text = { Text("筆記：$name") }, onClick = { linkMenu = false; linkType = LINK_NOTE; linkId = id })
                    }
                }
            }
            OutlinedTextField(note, { note = it }, label = { Text("備註（選填）") }, minLines = 3, modifier = Modifier.fillMaxWidth())

            // Google 日曆同步
            Row(
                Modifier.fillMaxWidth().clickable {
                    if (sync) sync = false else if (!app.calendarSync.hasPermission()) requestPermission() else ensureCalendarThen { sync = true }
                },
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text("同步到 Google 日曆", style = MaterialTheme.typography.bodyLarge)
                    Text("寫入手機上的 Google 日曆，可用日曆的提醒通知", style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Switch(sync, onCheckedChange = { on ->
                    if (!on) sync = false else if (!app.calendarSync.hasPermission()) requestPermission() else ensureCalendarThen { sync = true }
                })
            }
            if (sync) {
                Text("提醒", style = MaterialTheme.typography.titleSmall)
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    REMINDERS.forEach { m -> FilterChip(reminder == m, onClick = { reminder = m }, label = { Text(reminderLabel(m)) }) }
                }
            }
            if (planId != null) {
                TextButton(onClick = { confirmDelete = true }) { Text("刪除這個計畫", color = MaterialTheme.colorScheme.error) }
            }
        }
    }

    if (pickDate) {
        val st = rememberDatePickerState(initialSelectedDateMillis = LocalDate.ofEpochDay(date).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli())
        DatePickerDialog(
            onDismissRequest = { pickDate = false },
            confirmButton = {
                TextButton(onClick = {
                    st.selectedDateMillis?.let { date = Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().toEpochDay() }
                    pickDate = false
                }) { Text("確定") }
            },
            dismissButton = { TextButton(onClick = { pickDate = false }) { Text("取消") } },
        ) { DatePicker(st) }
    }
    if (pickTime) {
        val st = rememberTimePickerState(initialHour = (time ?: 9 * 60) / 60, initialMinute = (time ?: 0) % 60, is24Hour = true)
        AlertDialog(
            onDismissRequest = { pickTime = false },
            title = { Text("選擇時間") },
            text = { TimePicker(st) },
            confirmButton = { TextButton(onClick = { time = st.hour * 60 + st.minute; pickTime = false }) { Text("確定") } },
            dismissButton = { TextButton(onClick = { pickTime = false }) { Text("取消") } },
        )
    }
    calendars?.let { list ->
        CalendarPickerDialog(list, app.settings.calendarId.value, onDismiss = { calendars = null }) { c ->
            app.settings.setCalendarId(c.id); calendars = null; sync = true
        }
    }
    if (confirmDelete) {
        ConfirmDeleteDialog("刪除計畫？", "「$title」將被刪除" + if (original?.calendarEventId != null) "，Google 日曆上的對應行程也會一起刪除。" else "。",
            { confirmDelete = false }) {
            scope.launch { original?.let { repo.delete(it) }; withContext(Dispatchers.Main) { onDone() } }
        }
    }
}
