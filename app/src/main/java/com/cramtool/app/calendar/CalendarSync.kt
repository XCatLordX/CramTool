package com.cramtool.app.calendar

import android.Manifest
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.content.pm.PackageManager
import android.provider.CalendarContract
import androidx.core.content.ContextCompat
import com.cramtool.app.data.PlanEntity
import com.cramtool.app.data.planTypeLabel
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset

data class DeviceCalendar(val id: Long, val name: String, val account: String, val color: Int, val isGoogle: Boolean)

/** 手機日曆裡的一個行程（唯讀顯示用） */
data class DeviceEvent(val eventId: Long, val title: String, val date: LocalDate, val allDay: Boolean, val beginMs: Long, val color: Int, val calendarName: String)

/**
 * 透過 Android 系統日曆（CalendarContract）讀寫行程。
 * 寫入手機上 Google 帳號的日曆後，系統會自動同步到 Google 日曆（網頁、其他裝置都看得到）。
 */
class CalendarSync(private val context: Context) {
    private val cr get() = context.contentResolver

    fun hasPermission(): Boolean = listOf(Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR).all {
        ContextCompat.checkSelfPermission(context, it) == PackageManager.PERMISSION_GRANTED
    }

    /** 可寫入的日曆，Google 帳號優先 */
    fun writableCalendars(): List<DeviceCalendar> {
        if (!hasPermission()) return emptyList()
        val c = CalendarContract.Calendars._ID; val n = CalendarContract.Calendars.CALENDAR_DISPLAY_NAME
        val a = CalendarContract.Calendars.ACCOUNT_NAME; val t = CalendarContract.Calendars.ACCOUNT_TYPE
        val col = CalendarContract.Calendars.CALENDAR_COLOR; val lvl = CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL
        return runCatching {
            cr.query(CalendarContract.Calendars.CONTENT_URI, arrayOf(c, n, a, t, col, lvl),
                "$lvl >= ${CalendarContract.Calendars.CAL_ACCESS_CONTRIBUTOR}", null, null)?.use { cur ->
                val out = ArrayList<DeviceCalendar>()
                while (cur.moveToNext()) out += DeviceCalendar(
                    cur.getLong(0), cur.getString(1).orEmpty(), cur.getString(2).orEmpty(), cur.getInt(4),
                    cur.getString(3) == "com.google",
                )
                out.sortedWith(compareByDescending<DeviceCalendar> { it.isGoogle }.thenBy { it.name })
            }.orEmpty()
        }.getOrDefault(emptyList())
    }

    /** 新增或更新事件，回傳事件 id（失敗回傳 null） */
    fun upsert(plan: PlanEntity, calendarId: Long): Long? {
        if (!hasPermission() || calendarId < 0) return null
        return runCatching {
            val values = eventValues(plan, calendarId, ZoneId.systemDefault())
            val existing = plan.calendarEventId
            val id = if (existing != null &&
                cr.update(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, existing), values, null, null) > 0
            ) existing else cr.insert(CalendarContract.Events.CONTENT_URI, values)?.let { ContentUris.parseId(it) } ?: return null
            // 不加任何提醒（避免日曆 App 響鈴），舊版建立的提醒也一併清掉
            cr.delete(CalendarContract.Reminders.CONTENT_URI, "${CalendarContract.Reminders.EVENT_ID} = ?", arrayOf(id.toString()))
            id
        }.getOrNull()
    }

    /**
     * 清掉這些事件的所有提醒。Google 日曆同步時可能套上日曆的「預設通知」，
     * 所以每次開 App 都再清一次；本機刪除後會同步回 Google，之後就不會再響。
     */
    fun silence(eventIds: Collection<Long>) {
        if (!hasPermission() || eventIds.isEmpty()) return
        runCatching {
            val inList = eventIds.joinToString(",")
            cr.delete(CalendarContract.Reminders.CONTENT_URI, "${CalendarContract.Reminders.EVENT_ID} IN ($inList)", null)
            val off = ContentValues().apply { put(CalendarContract.Events.HAS_ALARM, 0) }
            eventIds.forEach { cr.update(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, it), off, null, null) }
        }
    }

    fun delete(eventId: Long) {
        if (!hasPermission()) return
        runCatching { cr.delete(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, eventId), null, null) }
    }

    /** 讀取期間內手機日曆的行程（不含 [exclude] 這些 CramTool 自己建立的事件） */
    fun events(from: LocalDate, to: LocalDate, exclude: Set<Long>): List<DeviceEvent> {
        if (!hasPermission()) return emptyList()
        val zone = ZoneId.systemDefault()
        val begin = from.atStartOfDay(zone).toInstant().toEpochMilli()
        val end = to.plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli()
        val uri = CalendarContract.Instances.CONTENT_URI.buildUpon().also {
            ContentUris.appendId(it, begin); ContentUris.appendId(it, end)
        }.build()
        return runCatching {
            cr.query(uri, arrayOf(
                CalendarContract.Instances.EVENT_ID, CalendarContract.Instances.TITLE, CalendarContract.Instances.BEGIN,
                CalendarContract.Instances.ALL_DAY, CalendarContract.Instances.DISPLAY_COLOR, CalendarContract.Instances.CALENDAR_DISPLAY_NAME,
            ), "${CalendarContract.Instances.VISIBLE} = 1", null, CalendarContract.Instances.BEGIN)?.use { cur ->
                val out = ArrayList<DeviceEvent>()
                while (cur.moveToNext()) {
                    val id = cur.getLong(0)
                    if (id in exclude) continue
                    val allDay = cur.getInt(3) == 1
                    val b = cur.getLong(2)
                    // 全天事件以 UTC 午夜儲存
                    val day = java.time.Instant.ofEpochMilli(b).atZone(if (allDay) ZoneOffset.UTC else zone).toLocalDate()
                    out += DeviceEvent(id, cur.getString(1).orEmpty().ifBlank { "（無標題）" }, day, allDay, b, cur.getInt(4), cur.getString(5).orEmpty())
                }
                out
            }.orEmpty()
        }.getOrDefault(emptyList())
    }

    companion object {
        /** 計畫 → 日曆事件欄位（純函式，方便測試） */
        fun eventValues(plan: PlanEntity, calendarId: Long, zone: ZoneId): ContentValues = ContentValues().apply {
            put(CalendarContract.Events.CALENDAR_ID, calendarId)
            put(CalendarContract.Events.TITLE, "【${planTypeLabel(plan.type)}】${plan.title}")
            put(CalendarContract.Events.DESCRIPTION, (plan.note.takeIf { it.isNotBlank() }?.plus("\n\n") ?: "") + "由 CramTool 學習計畫建立")
            val day = plan.localDate
            if (plan.timeMinutes == null) {
                val start = day.atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli()
                put(CalendarContract.Events.DTSTART, start)
                put(CalendarContract.Events.DTEND, start + 24 * 3600 * 1000L)
                put(CalendarContract.Events.ALL_DAY, 1)
                put(CalendarContract.Events.EVENT_TIMEZONE, "UTC")
            } else {
                val start = day.atStartOfDay(zone).plusMinutes(plan.timeMinutes.toLong()).toInstant().toEpochMilli()
                put(CalendarContract.Events.DTSTART, start)
                put(CalendarContract.Events.DTEND, start + 60 * 60 * 1000L)
                put(CalendarContract.Events.ALL_DAY, 0)
                put(CalendarContract.Events.EVENT_TIMEZONE, zone.id)
            }
            put(CalendarContract.Events.HAS_ALARM, 0)
        }
    }
}
