package com.cramtool.app

import android.app.Application
import com.cramtool.app.audio.SoundEffects
import com.cramtool.app.data.AppDatabase
import com.cramtool.app.data.AppSettings
import com.cramtool.app.calendar.CalendarSync
import com.cramtool.app.data.BackupManager
import com.cramtool.app.data.PlanRepository
import com.cramtool.app.data.TimetableRepository
import com.cramtool.app.data.NoteRepository
import com.cramtool.app.data.Repository
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

class CramApp : Application() {
    lateinit var repository: Repository
        private set
    lateinit var notes: NoteRepository
        private set
    lateinit var settings: AppSettings
        private set
    lateinit var sounds: SoundEffects
        private set
    lateinit var backup: BackupManager
        private set
    lateinit var calendarSync: CalendarSync
        private set
    lateinit var plans: PlanRepository
        private set
    lateinit var timetable: TimetableRepository
        private set

    /** 不隨畫面結束而取消的 scope，用來確保作答紀錄寫入 */
    val appScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onCreate() {
        super.onCreate()
        settings = AppSettings(this)
        sounds = SoundEffects(this, settings)
        val db = AppDatabase.create(this)
        repository = Repository(this, db)
        notes = NoteRepository(this, db)
        backup = BackupManager(this, db, repository, notes, settings)
        calendarSync = CalendarSync(this)
        plans = PlanRepository(db, calendarSync, settings)
        timetable = TimetableRepository(db)
        // 清掉沒有筆記引用的匯入檔（例如「取代」還原後留下的舊檔）
        appScope.launch { runCatching { notes.cleanupOrphanFiles() } }
        // 同步到日曆的計畫一律不響鈴：清掉舊版加上的提醒，以及 Google 日曆自動套用的預設通知
        appScope.launch { runCatching { plans.silenceCalendarReminders() } }
    }
}
