package com.cramtool.app.data

import com.cramtool.app.calendar.CalendarSync

/** 學習計畫：存資料庫，並視設定同步到手機日曆（Google 日曆） */
class PlanRepository(private val db: AppDatabase, private val sync: CalendarSync, private val settings: AppSettings) {
    private val dao = db.planDao()

    fun observeRange(from: Long, to: Long) = dao.observeRange(from, to)
    fun observeUpcoming(today: Long, limit: Int = 30) = dao.observeUpcoming(today, limit)
    fun observeSyncedEventIds() = dao.observeSyncedEventIds()
    suspend fun get(id: Long) = dao.get(id)

    /** 儲存（新增或修改），並同步日曆；回傳 (計畫 id, 同步是否成功；null = 未要求同步) */
    suspend fun save(plan: PlanEntity): Pair<Long, Boolean?> {
        val id = if (plan.id == 0L) dao.insert(plan) else { dao.update(plan); plan.id }
        var saved = plan.copy(id = id)
        val synced: Boolean? = when {
            saved.syncCalendar -> {
                val ev = sync.upsert(saved, settings.calendarId.value)
                if (ev != null && ev != saved.calendarEventId) { saved = saved.copy(calendarEventId = ev); dao.update(saved) }
                ev != null
            }
            saved.calendarEventId != null -> { // 取消同步：刪掉日曆上的事件
                sync.delete(saved.calendarEventId!!)
                dao.update(saved.copy(calendarEventId = null))
                null
            }
            else -> null
        }
        return id to synced
    }

    /** 把所有已同步行程的日曆提醒關掉（開 App 時執行） */
    suspend fun silenceCalendarReminders() {
        sync.silence(dao.getAll().mapNotNull { it.calendarEventId })
    }

    suspend fun setDone(plan: PlanEntity, done: Boolean) = dao.update(plan.copy(done = done))

    suspend fun delete(plan: PlanEntity) {
        plan.calendarEventId?.let(sync::delete)
        dao.delete(plan.id)
    }
}
