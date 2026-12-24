package com.cramtool.app.ui.plan

import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CalendarViewWeek
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FilledTonalIconButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.TopAppBar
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.cramtool.app.data.PeriodTime
import com.cramtool.app.data.ThemeColor
import com.cramtool.app.data.TimetableEntity
import com.cramtool.app.data.WEEKDAY_LABELS
import com.cramtool.app.data.weekdayName
import com.cramtool.app.ui.cramApp
import com.cramtool.app.ui.horizontalSafe
import com.cramtool.app.ui.notes.ConfirmDeleteDialog
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.LocalDate
import java.time.LocalTime

private val ROW_H = 64.dp

/** 課程顏色：淡色底 + 實色左邊條，淺色／深色都維持文字可讀 */
@Composable
private fun isDark() = MaterialTheme.colorScheme.background.luminance() < 0.5f

@Composable
fun courseAccent(c: ThemeColor): Color = Color(if (isDark()) c.dark else c.light)

@Composable
fun courseFill(c: ThemeColor): Color = courseAccent(c).copy(alpha = if (isDark()) 0.28f else 0.16f)

fun periodRange(e: TimetableEntity) = if (e.span > 1) "第 ${e.period}–${e.lastPeriod} 節" else "第 ${e.period} 節"
fun periodTimeRange(e: TimetableEntity, periods: List<PeriodTime>): String? {
    val s = periods.getOrNull(e.period - 1) ?: return null
    val t = periods.getOrNull(e.lastPeriod - 1) ?: s
    return "${PeriodTime.fmt(s.start)}–${PeriodTime.fmt(t.end)}"
}

/** 目前分鐘數，每 30 秒更新一次（用來標示正在上的課） */
@Composable
private fun nowMinutes(): Int {
    val v by produceState(LocalTime.now().let { it.hour * 60 + it.minute }) {
        while (true) { delay(30_000); value = LocalTime.now().let { it.hour * 60 + it.minute } }
    }
    return v
}

/** 週課表：點空堂新增、點課程編輯 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TimetableScreen(onBack: () -> Unit, onAdd: (day: Int, period: Int) -> Unit, onEdit: (Long) -> Unit, onSettings: () -> Unit) {
    val app = cramApp()
    val entries by remember { app.timetable.observeAll() }.collectAsState(initial = null)
    val periods by app.settings.periods.collectAsState()
    val weekend by app.settings.timetableWeekend.collectAsState()
    val today = remember { LocalDate.now().dayOfWeek.value }
    val now = nowMinutes()
    val list = entries.orEmpty()
    val dayCount = if (weekend || list.any { it.day > 5 }) 7 else 5

    Scaffold(
        topBar = {
            TopAppBar(
                navigationIcon = { IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "返回") } },
                title = { Text("課表") },
                actions = { IconButton(onClick = onSettings) { Icon(Icons.Default.Settings, "課表設定") } },
            )
        },
        floatingActionButton = {
            ExtendedFloatingActionButton(
                modifier = Modifier.horizontalSafe(),
                onClick = { onAdd(if (today <= dayCount) today else 1, 1) },
                icon = { Icon(Icons.Default.Add, null) },
                text = { Text("新增課程") },
            )
        },
    ) { pad ->
        Column(Modifier.fillMaxSize().padding(pad).verticalScroll(rememberScrollState()).horizontalSafe().padding(bottom = 96.dp)) {
            if (entries != null && list.isEmpty()) {
                Text("點格子就能加入課程；右上角可以設定每節上課時間、是否顯示週末。",
                    Modifier.padding(horizontal = 16.dp, vertical = 8.dp), style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            TimetableGrid(list, periods, dayCount, today, now, onAdd, onEdit)
            val hidden = list.count { it.period > periods.size }
            if (hidden > 0) {
                Text("有 $hidden 堂課排在第 ${periods.size} 節之後，請到課表設定增加節數才會顯示。",
                    Modifier.padding(16.dp), color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
            }
            HorizontalDivider(Modifier.padding(top = 16.dp))
            val todays = list.filter { it.day == today }
            Text("今天（${weekdayName(today)}）的課", style = MaterialTheme.typography.titleMedium,
                modifier = Modifier.padding(start = 16.dp, top = 16.dp, bottom = 4.dp))
            if (todays.isEmpty()) {
                Text("今天沒有課", Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                    style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            todays.forEach { e -> CourseRow(e, periods, now, onClick = { onEdit(e.id) }) }
        }
    }
}

@Composable
private fun CourseRow(e: TimetableEntity, periods: List<PeriodTime>, now: Int, onClick: () -> Unit) {
    val time = periodTimeRange(e, periods)
    val s = periods.getOrNull(e.period - 1)
    val t = periods.getOrNull(e.lastPeriod - 1) ?: s
    val status = when {
        s == null || t == null -> null
        now in s.start until t.end -> "上課中"
        now < s.start -> null
        else -> "已下課"
    }
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.width(4.dp).height(40.dp).background(courseAccent(e.themeColor), CircleShape))
        Column(Modifier.padding(start = 12.dp).weight(1f)) {
            Text(e.title, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis,
                color = if (status == "已下課") MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface)
            Text(listOfNotNull(periodRange(e), time, e.room.ifBlank { null }, e.teacher.ifBlank { null }).joinToString(" · "),
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if (status == "上課中") Text(status, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun TimetableGrid(
    entries: List<TimetableEntity>, periods: List<PeriodTime>, dayCount: Int, today: Int, now: Int,
    onAdd: (Int, Int) -> Unit, onEdit: (Long) -> Unit,
) {
    val scheme = MaterialTheme.colorScheme
    val n = periods.size
    val starts = entries.groupBy { it.day }.mapValues { (_, l) -> l.associateBy { it.period } }
    val timeW = 52.dp
    Column(Modifier.padding(horizontal = 8.dp)) {
        // 星期標題
        Row(Modifier.padding(vertical = 4.dp)) {
            Box(Modifier.width(timeW))
            (1..dayCount).forEach { d ->
                val isToday = d == today
                Box(Modifier.weight(1f).padding(horizontal = 2.dp), contentAlignment = Alignment.Center) {
                    Text(
                        WEEKDAY_LABELS[d - 1],
                        Modifier.background(if (isToday) scheme.primary else Color.Transparent, RoundedCornerShape(50))
                            .padding(horizontal = 10.dp, vertical = 2.dp),
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = if (isToday) FontWeight.Bold else FontWeight.Normal,
                        color = if (isToday) scheme.onPrimary else scheme.onSurfaceVariant,
                    )
                }
            }
        }
        Row {
            // 節次與時間
            Column(Modifier.width(timeW)) {
                periods.forEachIndexed { i, p ->
                    val current = now in p.start until p.end
                    Column(Modifier.height(ROW_H).fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                        Text("${i + 1}", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold,
                            color = if (current) scheme.primary else scheme.onSurface)
                        Text(PeriodTime.fmt(p.start), style = MaterialTheme.typography.labelSmall, color = if (current) scheme.primary else scheme.onSurfaceVariant)
                        Text(PeriodTime.fmt(p.end), style = MaterialTheme.typography.labelSmall, color = scheme.onSurfaceVariant.copy(alpha = 0.7f))
                    }
                }
            }
            (1..dayCount).forEach { d ->
                Column(Modifier.weight(1f).background(if (d == today) scheme.primary.copy(alpha = 0.05f) else Color.Transparent)) {
                    var p = 1
                    while (p <= n) {
                        val e = starts[d]?.get(p)
                        if (e != null) {
                            val span = minOf(e.span, n - p + 1)
                            val s = periods[p - 1]; val t = periods[p + span - 2]
                            CourseCell(e, ROW_H * span, live = d == today && now in s.start until t.end) { onEdit(e.id) }
                            p += span
                        } else {
                            val pp = p
                            Box(
                                Modifier.height(ROW_H).fillMaxWidth().padding(2.dp)
                                    .border(1.dp, scheme.outlineVariant.copy(alpha = 0.5f), RoundedCornerShape(8.dp))
                                    .clickable { onAdd(d, pp) }
                                    .clearAndSetSemantics { contentDescription = "${weekdayName(d)}第${pp}節：空堂，新增課程" },
                            )
                            p++
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CourseCell(e: TimetableEntity, height: Dp, live: Boolean, onClick: () -> Unit) {
    val accent = courseAccent(e.themeColor)
    Box(
        Modifier.height(height).fillMaxWidth().padding(2.dp)
            .background(courseFill(e.themeColor), RoundedCornerShape(8.dp))
            .then(if (live) Modifier.border(2.dp, accent, RoundedCornerShape(8.dp)) else Modifier)
            .clickable(onClick = onClick)
            .clearAndSetSemantics {
                contentDescription = "${weekdayName(e.day)}${periodRange(e).replace(" ", "")}：${e.title}" +
                    (if (e.room.isNotBlank()) "，${e.room}" else "") + if (live) "，上課中" else ""
            },
    ) {
        Box(Modifier.width(3.dp).height(height).padding(vertical = 6.dp).background(accent, RoundedCornerShape(2.dp)))
        Column(Modifier.padding(start = 7.dp, end = 3.dp, top = 4.dp, bottom = 4.dp)) {
            Text(e.title, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold,
                maxLines = if (e.span > 1) 4 else 2, overflow = TextOverflow.Ellipsis, color = MaterialTheme.colorScheme.onSurface)
            if (e.room.isNotBlank()) Text(e.room, style = MaterialTheme.typography.labelSmall, maxLines = 1, overflow = TextOverflow.Ellipsis,
                color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

/** 計畫頁上的「今天的課」小卡：點了開啟課表 */
@Composable
fun TodayClassesCard(onOpen: () -> Unit, modifier: Modifier = Modifier) {
    val app = cramApp()
    val entries by remember { app.timetable.observeAll() }.collectAsState(initial = null)
    val periods by app.settings.periods.collectAsState()
    val list = entries ?: return
    val today = remember { LocalDate.now().dayOfWeek.value }
    val now = nowMinutes()
    val todays = list.filter { it.day == today }
    val next = todays.firstOrNull { e -> periods.getOrNull(e.lastPeriod - 1)?.let { now < it.end } == true }
    val body = when {
        list.isEmpty() -> "還沒有課表，點這裡建立"
        todays.isEmpty() -> "今天沒有課"
        next == null -> "今天的 ${todays.size} 堂課都上完了"
        else -> {
            val s = periods.getOrNull(next.period - 1)
            val live = s != null && now >= s.start
            (if (live) "上課中：" else "下一堂：") + next.title + (periodTimeRange(next, periods)?.let { " · $it" } ?: "") +
                (if (next.room.isNotBlank()) " · ${next.room}" else "")
        }
    }
    Card(
        modifier.fillMaxWidth().clickable(onClick = onOpen),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerHigh),
    ) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Default.CalendarViewWeek, null, tint = MaterialTheme.colorScheme.primary)
            Column(Modifier.padding(start = 12.dp).weight(1f)) {
                Text(if (todays.isNotEmpty()) "課表 · 今天 ${todays.size} 堂課" else "課表", style = MaterialTheme.typography.bodyMedium)
                Text(body, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

// ---------------------------------------------------------------- 新增／編輯課程

@Composable
private fun Stepper(label: String, value: String, minusDesc: String, plusDesc: String, canMinus: Boolean, canPlus: Boolean, onMinus: () -> Unit, onPlus: () -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(label, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.width(56.dp))
        FilledTonalIconButton(onClick = onMinus, enabled = canMinus) { Icon(Icons.Default.Remove, minusDesc) }
        Text(value, style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center, modifier = Modifier.weight(1f))
        FilledTonalIconButton(onClick = onPlus, enabled = canPlus) { Icon(Icons.Default.Add, plusDesc) }
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun TimetableEditScreen(entryId: Long?, initialDay: Int, initialPeriod: Int, onDone: () -> Unit) {
    val app = cramApp()
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val periods by app.settings.periods.collectAsState()
    val n = periods.size

    var loaded by rememberSaveable { mutableStateOf(entryId == null) }
    var original by remember { mutableStateOf<TimetableEntity?>(null) }
    var title by rememberSaveable { mutableStateOf("") }
    var room by rememberSaveable { mutableStateOf("") }
    var teacher by rememberSaveable { mutableStateOf("") }
    var note by rememberSaveable { mutableStateOf("") }
    var day by rememberSaveable { mutableStateOf(initialDay.coerceIn(1, 7)) }
    var period by rememberSaveable { mutableStateOf(initialPeriod.coerceIn(1, maxOf(n, 1))) }
    var span by rememberSaveable { mutableStateOf(1) }
    var color by rememberSaveable { mutableStateOf(ThemeColor.BLUE.name) }
    var confirmDelete by remember { mutableStateOf(false) }
    val all by remember { app.timetable.observeAll() }.collectAsState(initial = emptyList())
    // 即時檢查：同一天的節次是否和其他課重疊
    val conflict = TimetableEntity(id = entryId ?: 0, day = day, period = period, span = span, title = "").let { c -> all.firstOrNull { c.overlaps(it) } }
    fun conflictText(c: TimetableEntity) = "和「${c.title}」（${weekdayName(c.day)}${periodRange(c)}）時間重疊"

    LaunchedEffect(entryId) {
        if (entryId == null) return@LaunchedEffect
        val e = app.timetable.get(entryId)
        original = e
        if (!loaded && e != null) {
            title = e.title; room = e.room; teacher = e.teacher; note = e.note
            day = e.day; period = e.period; span = e.span; color = e.color
        }
        loaded = true
    }

    fun save() {
        val t = title.trim()
        if (t.isEmpty()) { Toast.makeText(ctx, "請輸入課程名稱", Toast.LENGTH_SHORT).show(); return }
        conflict?.let { Toast.makeText(ctx, conflictText(it), Toast.LENGTH_LONG).show(); return }
        val e = (original ?: TimetableEntity(day = day, period = period, title = t)).copy(
            day = day, period = period, span = span, title = t, room = room.trim(), teacher = teacher.trim(), note = note.trim(), color = color,
        )
        scope.launch {
            val conflict = app.timetable.save(e)
            withContext(Dispatchers.Main) {
                if (conflict != null) Toast.makeText(ctx, conflictText(conflict), Toast.LENGTH_LONG).show()
                else { Toast.makeText(ctx, "已儲存", Toast.LENGTH_SHORT).show(); onDone() }
            }
        }
    }

    Scaffold(topBar = {
        TopAppBar(
            navigationIcon = { IconButton(onClick = onDone) { Icon(Icons.Default.Close, "取消") } },
            title = { Text(if (entryId == null) "新增課程" else "編輯課程") },
            actions = { TextButton(onClick = ::save, enabled = loaded) { Text("儲存") } },
        )
    }) { pad ->
        Column(
            Modifier.fillMaxSize().padding(pad).consumeWindowInsets(pad).imePadding().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            OutlinedTextField(title, { title = it }, label = { Text("課程名稱（例如：生物、微積分）") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(room, { room = it }, label = { Text("教室") }, singleLine = true, modifier = Modifier.weight(1f))
                OutlinedTextField(teacher, { teacher = it }, label = { Text("老師") }, singleLine = true, modifier = Modifier.weight(1f))
            }
            Text("星期", style = MaterialTheme.typography.bodyLarge)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                (1..7).forEach { d ->
                    FilterChip(day == d, onClick = { day = d }, label = { Text(WEEKDAY_LABELS[d - 1]) },
                        modifier = Modifier.semantics { contentDescription = weekdayName(d) })
                }
            }
            Stepper("節次", "第 $period 節", "上一節", "下一節", canMinus = period > 1, canPlus = period < n,
                onMinus = { period-- }, onPlus = { period++; span = span.coerceAtMost(n - period + 1) })
            Stepper("連堂", "$span 節", "少一節", "多一節", canMinus = span > 1, canPlus = period + span - 1 < n,
                onMinus = { span-- }, onPlus = { span++ })
            periodTimeRange(TimetableEntity(day = day, period = period, span = span, title = ""), periods)?.let {
                Text("${weekdayName(day)} ${if (span > 1) "第 $period–${period + span - 1} 節" else "第 $period 節"} · $it",
                    style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            conflict?.let {
                Text("⚠ ${conflictText(it)}，請換一個時間", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.error)
            }
            Text("顏色", style = MaterialTheme.typography.bodyLarge)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                ThemeColor.entries.forEach { c ->
                    val sel = color == c.name
                    Box(
                        Modifier.size(40.dp)
                            .border(if (sel) 3.dp else 0.dp, if (sel) MaterialTheme.colorScheme.onSurface else Color.Transparent, CircleShape)
                            .padding(if (sel) 5.dp else 0.dp)
                            .background(courseAccent(c), CircleShape)
                            .clickable(role = Role.RadioButton) { color = c.name }
                            .semantics { contentDescription = "課程顏色：${c.label}"; selected = sel },
                        contentAlignment = Alignment.Center,
                    ) { if (sel) Icon(Icons.Default.Check, null, tint = Color.White, modifier = Modifier.size(18.dp)) }
                }
            }
            OutlinedTextField(note, { note = it }, label = { Text("備註（選填）") }, minLines = 2, modifier = Modifier.fillMaxWidth())
            if (entryId != null) {
                TextButton(onClick = { confirmDelete = true }) { Text("刪除這堂課", color = MaterialTheme.colorScheme.error) }
            }
        }
    }

    if (confirmDelete) {
        ConfirmDeleteDialog("刪除課程？", "「$title」（${weekdayName(day)}第 $period 節）將從課表刪除。", { confirmDelete = false }) {
            scope.launch { entryId?.let { app.timetable.delete(it) }; withContext(Dispatchers.Main) { onDone() } }
        }
    }
}

// ---------------------------------------------------------------- 課表設定

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TimetableSettingsScreen(onBack: () -> Unit) {
    val app = cramApp()
    val ctx = LocalContext.current
    val periods by app.settings.periods.collectAsState()
    val weekend by app.settings.timetableWeekend.collectAsState()
    /** 正在調整的時間：(第幾節的 index, 是否為開始時間) */
    var editing by remember { mutableStateOf<Pair<Int, Boolean>?>(null) }

    Scaffold(topBar = {
        TopAppBar(
            navigationIcon = { IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "返回") } },
            title = { Text("課表設定") },
        )
    }) { pad ->
        Column(Modifier.fillMaxSize().padding(pad).verticalScroll(rememberScrollState()).padding(vertical = 8.dp)) {
            Row(
                Modifier.fillMaxWidth().clickable { app.settings.setTimetableWeekend(!weekend) }.padding(horizontal = 16.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text("顯示星期六、日", style = MaterialTheme.typography.bodyLarge)
                    Text("週末有課時會自動顯示", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Switch(weekend, onCheckedChange = app.settings::setTimetableWeekend)
            }
            HorizontalDivider(Modifier.padding(vertical = 8.dp))
            Text("每節上課時間（共 ${periods.size} 節）", style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp))
            Text("點時間即可修改", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 16.dp))
            periods.forEachIndexed { i, p ->
                Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 2.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("第 ${i + 1} 節", style = MaterialTheme.typography.bodyLarge, modifier = Modifier.width(72.dp))
                    AssistChip(onClick = { editing = i to true }, label = { Text(PeriodTime.fmt(p.start)) },
                        modifier = Modifier.semantics { contentDescription = "第${i + 1}節開始時間 ${PeriodTime.fmt(p.start)}" })
                    Text("–", Modifier.padding(horizontal = 8.dp))
                    AssistChip(onClick = { editing = i to false }, label = { Text(PeriodTime.fmt(p.end)) },
                        modifier = Modifier.semantics { contentDescription = "第${i + 1}節結束時間 ${PeriodTime.fmt(p.end)}" })
                }
            }
            Row(Modifier.padding(16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = { app.settings.setPeriods(periods + PeriodTime.next(periods)) },
                    enabled = periods.size < com.cramtool.app.data.AppSettings.MAX_PERIODS) { Text("新增一節") }
                OutlinedButton(onClick = { app.settings.setPeriods(periods.dropLast(1)) }, enabled = periods.size > 1) { Text("刪除最後一節") }
            }
            TextButton(onClick = { app.settings.setPeriods(PeriodTime.DEFAULT) }, modifier = Modifier.padding(horizontal = 8.dp)) {
                Text("還原預設時間（8:10 開始、8 節）")
            }
        }
    }

    editing?.let { (i, isStart) ->
        val p = periods[i]
        val init = if (isStart) p.start else p.end
        val st = rememberTimePickerState(initialHour = init / 60, initialMinute = init % 60, is24Hour = true)
        AlertDialog(
            onDismissRequest = { editing = null },
            title = { Text("第 ${i + 1} 節${if (isStart) "開始" else "結束"}時間") },
            text = { TimePicker(st) },
            confirmButton = {
                TextButton(onClick = {
                    val m = st.hour * 60 + st.minute
                    val np = if (isStart) PeriodTime(m, if (p.end > m) p.end else (m + 50).coerceAtMost(1439)) else PeriodTime(p.start, m)
                    if (np.end <= np.start) Toast.makeText(ctx, "結束時間要晚於開始時間", Toast.LENGTH_SHORT).show()
                    else { app.settings.setPeriods(periods.toMutableList().also { it[i] = np }); editing = null }
                }) { Text("確定") }
            },
            dismissButton = { TextButton(onClick = { editing = null }) { Text("取消") } },
        )
    }
}
