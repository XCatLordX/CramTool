package com.cramtool.app.calendar

import java.time.LocalDate
import java.time.YearMonth
import java.time.temporal.ChronoUnit

/** 月曆格子計算（週日開始，與台灣常見月曆一致） */
object CalendarMath {
    val WEEK_LABELS = listOf("日", "一", "二", "三", "四", "五", "六")

    /** 該月月曆的所有格子（含前後月份補齊），一定是 7 的倍數 */
    fun monthGrid(month: YearMonth): List<LocalDate> {
        val first = month.atDay(1)
        val lead = first.dayOfWeek.value % 7 // 週日 = 0
        val start = first.minusDays(lead.toLong())
        val cells = ((lead + month.lengthOfMonth() + 6) / 7) * 7
        return (0 until cells).map { start.plusDays(it.toLong()) }
    }

    fun daysUntil(today: LocalDate, target: LocalDate): Long = ChronoUnit.DAYS.between(today, target)

    /** 倒數文字：今天、明天、還有 N 天、已過 N 天 */
    fun countdown(today: LocalDate, target: LocalDate): String {
        val d = daysUntil(today, target)
        return when {
            d == 0L -> "就是今天"
            d == 1L -> "明天"
            d > 1 -> "還有 $d 天"
            else -> "已過 ${-d} 天"
        }
    }

    fun weekdayLabel(d: LocalDate): String = WEEK_LABELS[d.dayOfWeek.value % 7]

}
