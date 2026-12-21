package com.cramtool.app

import android.Manifest
import android.provider.CalendarContract
import com.cramtool.app.calendar.CalendarMath
import com.cramtool.app.calendar.CalendarSync
import com.cramtool.app.data.PLAN_EXAM
import com.cramtool.app.data.PlanEntity
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows
import org.robolectric.annotation.Config
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class CalendarTest {
    @Test fun monthGridStartsOnSunday() {
        val nov = CalendarMath.monthGrid(YearMonth.of(2026, 11)) // 2026/11/1 是星期日
        assertEquals(LocalDate.of(2026, 11, 1), nov.first())
        assertEquals(35, nov.size)
        val dec = CalendarMath.monthGrid(YearMonth.of(2026, 12)) // 12/1 是星期二 → 前面補 2 天
        assertEquals(LocalDate.of(2026, 11, 29), dec.first())
        assertEquals(0, dec.size % 7)
        assertTrue(LocalDate.of(2026, 12, 31) in dec)
    }

    @Test fun countdownText() {
        val t = LocalDate.of(2026, 11, 29)
        assertEquals("就是今天", CalendarMath.countdown(t, t))
        assertEquals("明天", CalendarMath.countdown(t, t.plusDays(1)))
        assertEquals("還有 5 天", CalendarMath.countdown(t, t.plusDays(5)))
        assertEquals("已過 2 天", CalendarMath.countdown(t, t.minusDays(2)))
    }

    @Test fun eventValuesAllDayAndTimed() {
        val d = LocalDate.of(2026, 12, 4)
        val allDay = CalendarSync.eventValues(PlanEntity(title = "期中考", type = PLAN_EXAM, date = d.toEpochDay()), 7, ZoneId.of("Asia/Taipei"))
        assertEquals("【考試】期中考", allDay.getAsString(CalendarContract.Events.TITLE))
        assertEquals(d.toEpochDay() * 86_400_000L, allDay.getAsLong(CalendarContract.Events.DTSTART))
        assertEquals(1, allDay.getAsInteger(CalendarContract.Events.ALL_DAY))
        assertEquals("UTC", allDay.getAsString(CalendarContract.Events.EVENT_TIMEZONE))
        assertEquals(7L, allDay.getAsLong(CalendarContract.Events.CALENDAR_ID))

        val timed = CalendarSync.eventValues(PlanEntity(title = "期中考", type = PLAN_EXAM, date = d.toEpochDay(), timeMinutes = 9 * 60 + 30), 7, ZoneId.of("Asia/Taipei"))
        // 台北 09:30 = UTC 01:30
        assertEquals(d.toEpochDay() * 86_400_000L + 90 * 60_000L, timed.getAsLong(CalendarContract.Events.DTSTART))
        assertEquals(60 * 60_000L, timed.getAsLong(CalendarContract.Events.DTEND) - timed.getAsLong(CalendarContract.Events.DTSTART))
        assertEquals("Asia/Taipei", timed.getAsString(CalendarContract.Events.EVENT_TIMEZONE))
    }

    @Test fun saveWithSyncWritesEventWithoutReminder() = runBlocking {
        val app = RuntimeEnvironment.getApplication() as CramApp
        Shadows.shadowOf(app).grantPermissions(Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR)
        app.settings.setCalendarId(3)
        val (id, synced) = app.plans.save(PlanEntity(title = "報告截止", date = LocalDate.now().toEpochDay(), syncCalendar = true, reminderMinutes = 1440))
        assertEquals(true, synced)
        assertNotNull(app.plans.get(id)!!.calendarEventId)
        val inserts = Shadows.shadowOf(app.contentResolver).insertStatements
        assertTrue(inserts.any { it.uri == CalendarContract.Events.CONTENT_URI && it.contentValues.getAsString(CalendarContract.Events.TITLE).contains("報告截止") })
        // 不會響鈴：不建立任何提醒，且事件標記為無提醒
        assertTrue(inserts.none { it.uri == CalendarContract.Reminders.CONTENT_URI })
        val ev = inserts.first { it.uri == CalendarContract.Events.CONTENT_URI }
        assertEquals(0, ev.contentValues.getAsInteger(CalendarContract.Events.HAS_ALARM))
        // 清除提醒：刪掉這個事件的提醒
        app.plans.silenceCalendarReminders()
        val deletes = Shadows.shadowOf(app.contentResolver).deleteStatements
        assertTrue(deletes.any { it.uri == CalendarContract.Reminders.CONTENT_URI && it.where.contains("IN (") })
    }

    @Test fun saveWithoutPermissionReportsFailure() = runBlocking {
        val app = RuntimeEnvironment.getApplication() as CramApp
        val (_, synced) = app.plans.save(PlanEntity(title = "x", date = 0, syncCalendar = true))
        assertEquals(false, synced)
    }
}
