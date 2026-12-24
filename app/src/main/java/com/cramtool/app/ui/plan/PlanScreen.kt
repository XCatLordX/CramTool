package com.cramtool.app.ui.plan

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.filled.MenuBook
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CalendarViewWeek
import androidx.compose.material.icons.filled.EventAvailable
import androidx.compose.material.icons.filled.Quiz
import androidx.compose.material.icons.filled.Sync
import androidx.compose.material.icons.filled.Today
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.cramtool.app.calendar.CalendarMath
import com.cramtool.app.calendar.DeviceEvent
import com.cramtool.app.data.LINK_BANK
import com.cramtool.app.data.LINK_NOTE
import com.cramtool.app.data.PLAN_DEADLINE
import com.cramtool.app.data.PLAN_EXAM
import com.cramtool.app.data.PlanEntity
import com.cramtool.app.data.planTypeLabel
import com.cramtool.app.ui.cramApp
import com.cramtool.app.ui.horizontalSafe
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.LocalDate
import java.time.YearMonth

/** 計畫類型顏色（已用 dataviz 驗證工具檢查：淺色／深色各自通過；清單一定同時顯示文字標籤） */
@Composable
fun planColor(type: Int): Color {
    val dark = MaterialTheme.colorScheme.background.luminance() < 0.5f
    return when (type) {
        PLAN_EXAM -> if (dark) Color(0xFFEF5350) else Color(0xFFD32F2F)
        PLAN_DEADLINE -> if (dark) Color(0xFF26A69A) else Color(0xFF00897B)
        else -> if (dark) Color(0xFF7986CB) else Color(0xFF3949AB)
    }
}

fun formatPlanTime(p: PlanEntity) = p.timeMinutes?.let { "%d:%02d".format(it / 60, it % 60) } ?: "全天"
fun formatDate(d: LocalDate) = "${d.monthValue}/${d.dayOfMonth}（${CalendarMath.weekdayLabel(d)}）"

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PlanScreen(
    onAdd: (LocalDate) -> Unit,
    onEdit: (Long) -> Unit,
    onOpenBank: (Long) -> Unit,
    onOpenNote: (Long) -> Unit,
    onCalendarSettings: () -> Unit,
    onTimetable: () -> Unit = {},
    bottomBar: @Composable () -> Unit = {},
) {
    val app = cramApp()
    val repo = app.plans
    val scope = rememberCoroutineScope()
    val today = remember { LocalDate.now() }
    var month by rememberSaveable { mutableStateOf(YearMonth.from(today).toString()) }
    val ym = YearMonth.parse(month)
    var selected by rememberSaveable { mutableStateOf(today.toEpochDay()) }
    val selDate = LocalDate.ofEpochDay(selected)

    val grid = remember(ym) { CalendarMath.monthGrid(ym) }
    val plans by remember(ym) { repo.observeRange(grid.first().toEpochDay(), grid.last().toEpochDay()) }.collectAsState(initial = emptyList())
    val upcoming by remember { repo.observeUpcoming(today.toEpochDay(), 20) }.collectAsState(initial = emptyList())
    val syncedIds by remember { repo.observeSyncedEventIds() }.collectAsState(initial = emptyList())
    val showDevice by app.settings.showDeviceEvents.collectAsState()
    val deviceEvents by produceState(emptyList<DeviceEvent>(), ym, showDevice, syncedIds) {
        value = if (!showDevice) emptyList()
        else withContext(Dispatchers.IO) { app.calendarSync.events(grid.first(), grid.last(), syncedIds.toSet()) }
    }
    val byDay = plans.groupBy { it.date }
    val eventsByDay = deviceEvents.groupBy { it.date.toEpochDay() }
    val nextExam = upcoming.firstOrNull { it.type == PLAN_EXAM || it.type == PLAN_DEADLINE }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("學習計畫") },
                actions = {
                    IconButton(onClick = { month = YearMonth.from(today).toString(); selected = today.toEpochDay() }) { Icon(Icons.Default.Today, "今天") }
                    IconButton(onClick = onTimetable) { Icon(Icons.Default.CalendarViewWeek, "課表") }
                    IconButton(onClick = onCalendarSettings) { Icon(Icons.Default.Sync, "Google 日曆同步設定") }
                },
            )
        },
        floatingActionButton = {
            ExtendedFloatingActionButton(
                modifier = Modifier.horizontalSafe(),
                onClick = { onAdd(selDate) },
                icon = { Icon(Icons.Default.Add, null) },
                text = { Text("新增計畫") },
            )
        },
        bottomBar = bottomBar,
    ) { pad ->
        LazyColumn(Modifier.fillMaxSize().padding(pad), contentPadding = PaddingValues(bottom = 96.dp)) {
            nextExam?.let { e ->
                item {
                    Card(
                        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp).clickable { onEdit(e.id) },
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.secondaryContainer),
                    ) {
                        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Default.EventAvailable, null, tint = planColor(e.type))
                            Column(Modifier.padding(start = 12.dp).weight(1f)) {
                                Text("距離「${e.title}」", style = MaterialTheme.typography.bodyMedium)
                                Text(formatDate(e.localDate) + " · " + planTypeLabel(e.type), style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            Text(CalendarMath.countdown(today, e.localDate), style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
            item { TodayClassesCard(onTimetable, Modifier.padding(horizontal = 16.dp, vertical = 4.dp)) }
            // 月份切換
            item {
                Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = { month = ym.minusMonths(1).toString() }) { Icon(Icons.AutoMirrored.Filled.KeyboardArrowLeft, "上個月") }
                    Text("${ym.year} 年 ${ym.monthValue} 月", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f),
                        textAlign = androidx.compose.ui.text.style.TextAlign.Center)
                    IconButton(onClick = { month = ym.plusMonths(1).toString() }) { Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, "下個月") }
                }
            }
            item {
                MonthGrid(grid, ym, today, selDate, byDay, eventsByDay) { d ->
                    selected = d.toEpochDay()
                    if (YearMonth.from(d) != ym) month = YearMonth.from(d).toString()
                }
            }
            item {
                Text(
                    formatDate(selDate) + if (selDate == today) " · 今天" else "",
                    style = MaterialTheme.typography.titleMedium,
                    modifier = Modifier.padding(start = 16.dp, top = 16.dp, bottom = 4.dp),
                )
            }
            val dayPlans = byDay[selected].orEmpty()
            val dayEvents = eventsByDay[selected].orEmpty()
            if (dayPlans.isEmpty() && dayEvents.isEmpty()) {
                item { Text("這天沒有安排。按右下角「新增計畫」加入考試、截止日或讀書計畫。", Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                    style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant) }
            }
            items(dayPlans, key = { "p" + it.id }) { p ->
                PlanRow(p, onClick = { onEdit(p.id) }, onToggle = { scope.launch { repo.setDone(p, it) } },
                    onOpenLink = { if (p.linkType == LINK_BANK) p.linkId?.let(onOpenBank) else if (p.linkType == LINK_NOTE) p.linkId?.let(onOpenNote) })
            }
            items(dayEvents, key = { "e" + it.eventId + "_" + it.beginMs }) { e -> DeviceEventRow(e) }

            if (upcoming.isNotEmpty()) {
                item {
                    HorizontalDivider(Modifier.padding(top = 16.dp))
                    Text("接下來", style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(start = 16.dp, top = 16.dp, bottom = 4.dp))
                }
                items(upcoming.take(8), key = { "u" + it.id }) { p ->
                    PlanRow(p, showDate = true, onClick = { onEdit(p.id) }, onToggle = { scope.launch { repo.setDone(p, it) } },
                        onOpenLink = { if (p.linkType == LINK_BANK) p.linkId?.let(onOpenBank) else if (p.linkType == LINK_NOTE) p.linkId?.let(onOpenNote) })
                }
            }
        }
    }
}

@Composable
private fun MonthGrid(
    grid: List<LocalDate>, month: YearMonth, today: LocalDate, selected: LocalDate,
    plans: Map<Long, List<PlanEntity>>, events: Map<Long, List<DeviceEvent>>, onPick: (LocalDate) -> Unit,
) {
    val scheme = MaterialTheme.colorScheme
    Column(Modifier.padding(horizontal = 8.dp)) {
        Row {
            CalendarMath.WEEK_LABELS.forEach {
                Text(it, Modifier.weight(1f), textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                    style = MaterialTheme.typography.labelMedium, color = scheme.onSurfaceVariant)
            }
        }
        grid.chunked(7).forEach { week ->
            Row {
                week.forEach { d ->
                    val inMonth = YearMonth.from(d) == month
                    val isSel = d == selected
                    val dayPlans = plans[d.toEpochDay()].orEmpty()
                    val dayEvents = events[d.toEpochDay()].orEmpty()
                    Column(
                        Modifier.weight(1f).aspectRatio(0.9f).padding(2.dp)
                            .background(if (isSel) scheme.primaryContainer else Color.Transparent, androidx.compose.foundation.shape.RoundedCornerShape(12.dp))
                            .clickable { onPick(d) }
                            .semantics { contentDescription = "${d.monthValue}月${d.dayOfMonth}日" + if (dayPlans.isNotEmpty()) "，${dayPlans.size} 個計畫" else "" },
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center,
                    ) {
                        Box(
                            Modifier.size(28.dp).then(if (d == today) Modifier.border(1.5.dp, scheme.primary, CircleShape) else Modifier),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                "${d.dayOfMonth}",
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = if (d == today || isSel) FontWeight.Bold else FontWeight.Normal,
                                color = if (inMonth) scheme.onSurface else scheme.onSurface.copy(alpha = 0.35f),
                            )
                        }
                        Spacer(Modifier.height(2.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(2.dp), modifier = Modifier.height(6.dp)) {
                            dayPlans.take(3).forEach { p ->
                                Box(Modifier.size(6.dp).background(if (p.done) scheme.outlineVariant else planColor(p.type), CircleShape))
                            }
                            if (dayEvents.isNotEmpty() && dayPlans.size < 3) Box(Modifier.size(6.dp).border(1.dp, scheme.outline, CircleShape))
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun PlanRow(p: PlanEntity, showDate: Boolean = false, onClick: () -> Unit, onToggle: (Boolean) -> Unit, onOpenLink: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(start = 4.dp, end = 8.dp, top = 2.dp, bottom = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Checkbox(p.done, onCheckedChange = onToggle)
        Box(Modifier.width(4.dp).height(36.dp).background(planColor(p.type), CircleShape))
        Column(Modifier.padding(start = 10.dp).weight(1f)) {
            Text(
                p.title, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodyLarge,
                textDecoration = if (p.done) TextDecoration.LineThrough else null,
                color = if (p.done) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
            )
            Text(
                listOfNotNull(
                    planTypeLabel(p.type),
                    if (showDate) formatDate(p.localDate) else null,
                    formatPlanTime(p),
                    if (p.syncCalendar) "已同步日曆" else null,
                ).joinToString(" · "),
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        if (p.linkType != 0 && p.linkId != null) {
            IconButton(onClick = onOpenLink) {
                if (p.linkType == LINK_BANK) Icon(Icons.Default.Quiz, "開啟連結的題庫")
                else Icon(Icons.AutoMirrored.Filled.MenuBook, "開啟連結的筆記")
            }
        }
    }
}

@Composable
private fun DeviceEventRow(e: DeviceEvent) {
    Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 6.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(10.dp).background(Color(e.color or 0xFF000000.toInt()), CircleShape))
        Column(Modifier.padding(start = 12.dp)) {
            Text(e.title, style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(
                (if (e.allDay) "全天" else java.text.SimpleDateFormat("H:mm", java.util.Locale.getDefault()).format(java.util.Date(e.beginMs))) +
                    " · ${e.calendarName}（Google 日曆，唯讀）",
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}
