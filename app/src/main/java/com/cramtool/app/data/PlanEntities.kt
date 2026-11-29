package com.cramtool.app.data

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey
import java.time.LocalDate

const val PLAN_EXAM = 0
const val PLAN_DEADLINE = 1
const val PLAN_STUDY = 2

const val LINK_NONE = 0
const val LINK_BANK = 1
const val LINK_NOTE = 2

fun planTypeLabel(type: Int) = when (type) { PLAN_EXAM -> "考試"; PLAN_DEADLINE -> "截止日"; else -> "讀書" }

/** 學習計畫：考試、截止日、讀書安排 */
@Entity(tableName = "plans", indices = [Index("date")])
data class PlanEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val title: String,
    val type: Int = PLAN_STUDY,
    /** LocalDate.toEpochDay() */
    val date: Long,
    /** 一天中的分鐘數（例如 9:30 = 570）；null = 全天 */
    val timeMinutes: Int? = null,
    val note: String = "",
    val linkType: Int = LINK_NONE,
    val linkId: Long? = null,
    val done: Boolean = false,
    /** 提醒：事件開始前幾分鐘（透過 Google 日曆通知）；null = 不提醒 */
    val reminderMinutes: Int? = null,
    /** 是否同步到手機上的日曆（Google 日曆） */
    val syncCalendar: Boolean = false,
    /** 已寫入日曆的事件 id（此裝置專用） */
    val calendarEventId: Long? = null,
    val createdAt: Long = System.currentTimeMillis(),
) {
    val localDate: LocalDate get() = LocalDate.ofEpochDay(date)
}
