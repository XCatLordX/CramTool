package com.cramtool.app.data

import androidx.room.withTransaction
import com.cramtool.app.data.BackupCodec.dto
import com.cramtool.app.data.BackupCodec.entity

/** 匯出／還原所有資料（題庫、題目、作答紀錄、資料夾、筆記、設定） */
class BackupManager(
    private val context: android.content.Context,
    private val db: AppDatabase,
    private val repo: Repository,
    private val notes: NoteRepository,
    private val settings: AppSettings,
) {
    private val cram = db.dao()
    private val noteDao = db.noteDao()
    private val statsDao = db.statsDao()
    private val planDao = db.planDao()
    private val timetableDao = db.timetableDao()

    suspend fun export(appVersion: String): BackupFile = BackupFile(
        exportedAt = System.currentTimeMillis(),
        appVersion = appVersion,
        banks = cram.getBanks().map { it.dto() },
        questions = cram.getAllQuestions().map { it.dto() },
        folders = noteDao.getAllFolders().map { it.dto() },
        notes = noteDao.getAllNotes().map { it.dto() },
        answerLog = statsDao.getAllLogs().map { it.dto() },
        exams = statsDao.getAllExams().map { it.dto() },
        plans = planDao.getAll().map { it.dto() },
        timetable = timetableDao.getAll().map { it.dto() },
        settings = exportSettings(),
    )

    /**
     * @param replace true = 先清空現有資料再還原（並套用備份中的設定）；false = 合併（加入現有資料）
     */
    suspend fun restore(file: BackupFile, replace: Boolean): BackupSummary {
        db.withTransaction {
            if (replace) {
                cram.deleteAllBanks()      // 題目隨外鍵一起刪除
                noteDao.deleteAllNotes()
                noteDao.deleteAllFolders()
            }
            // 題庫：舊 id → 新 id
            if (replace) { statsDao.deleteAllLogs(); statsDao.deleteAllExams(); planDao.deleteAll(); timetableDao.deleteAll() }
            val bankMap = file.banks.associate { it.id to cram.insertBank(BankEntity(name = it.name, description = it.description, createdAt = it.createdAt)) }
            // 題目逐題插入以取得新 id（作答紀錄要對應到新題目）
            val questionMap = HashMap<Long, Long>()
            file.questions.forEach { q -> bankMap[q.bankId]?.let { b -> questionMap[q.id] = cram.insertQuestion(q.entity(b)) } }
            statsDao.insertLogs(file.answerLog.map { l ->
                AnswerLogEntity(
                    questionId = questionMap[l.questionId] ?: -1, bankId = bankMap[l.bankId] ?: -1,
                    chapter = l.chapter, correct = l.correct, answeredAt = l.answeredAt, mode = l.mode,
                )
            })
            file.exams.forEach { e ->
                statsDao.insertExam(ExamResultEntity(
                    bankId = bankMap[e.bankId] ?: -1, bankName = e.bankName, startedAt = e.startedAt, finishedAt = e.finishedAt,
                    timeLimitSec = e.timeLimitSec, durationSec = e.durationSec, total = e.total, correct = e.correct, unanswered = e.unanswered,
                ))
            }

            // 資料夾：先全部建在最上層，再依對照表接回父資料夾
            val folderMap = file.folders.associate { it.id to noteDao.insertFolder(FolderEntity(name = it.name, createdAt = it.createdAt)) }
            file.folders.forEach { f ->
                val parent = f.parentId?.let { folderMap[it] }
                if (parent != null) noteDao.moveFolder(folderMap.getValue(f.id), parent)
            }
            val noteMap = HashMap<Long, Long>()
            file.notes.forEach { n ->
                // 匯入的文件：若原始檔還在這支手機上，複製一份給新筆記（各自擁有檔案，刪除時互不影響）
                val newPath = n.sourcePath?.let { DocumentFiles.duplicate(context, it) }
                val content = if (n.sourcePath != null && newPath != null)
                    n.content.replace(DocumentFiles.mediaDir(n.sourcePath).path, DocumentFiles.mediaDir(newPath).path) else n.content
                noteMap[n.id] = noteDao.insertNote(n.entity(n.folderId?.let { folderMap[it] }, newPath, content))
            }
            // 計畫：連結對應到新的題庫／筆記 id；日曆事件屬於原裝置，還原後需重新同步（開啟編輯儲存即可）
            file.plans.forEach { p ->
                val newLink = when (p.linkType) { LINK_BANK -> p.linkId?.let { bankMap[it] }; LINK_NOTE -> p.linkId?.let { noteMap[it] }; else -> null }
                planDao.insert(PlanEntity(
                    title = p.title, type = p.type, date = p.date, timeMinutes = p.timeMinutes, note = p.note,
                    linkType = if (newLink == null) LINK_NONE else p.linkType, linkId = newLink, done = p.done,
                    reminderMinutes = p.reminderMinutes, syncCalendar = false, createdAt = p.createdAt,
                ))
            }
            // 課表：合併時略過完全相同的課（同一天、同節次、同名稱）
            val existing = timetableDao.getAll().toMutableList()
            file.timetable.forEach { t ->
                val e = TimetableEntity(
                    day = t.day.coerceIn(1, 7), period = t.period.coerceAtLeast(1), span = t.span.coerceIn(1, AppSettings.MAX_PERIODS),
                    title = t.title, room = t.room, teacher = t.teacher, note = t.note, color = t.color, createdAt = t.createdAt,
                )
                if (existing.none { it.day == e.day && it.period == e.period && it.span == e.span && it.title == e.title }) existing += e.copy(id = timetableDao.insert(e))
            }
        }
        if (replace) importSettings(file.settings)
        return BackupSummary.of(file)
    }

    private fun exportSettings(): Map<String, String> = mapOf(
        "themeMode" to settings.themeMode.value.name,
        "dynamicColor" to settings.dynamicColor.value.toString(),
        "themeColor" to settings.themeColor.value.name,
        "pureBlack" to settings.pureBlack.value.toString(),
        "quizCount" to settings.quizCount.value.toString(),
        "soundEnabled" to settings.soundEnabled.value.toString(),
        "soundStyle" to settings.soundStyle.value.name,
        "soundVolume" to settings.soundVolume.value.toString(),
        "hapticsEnabled" to settings.hapticsEnabled.value.toString(),
        "shuffleOptions" to settings.shuffleOptions.value.toString(),
        "masteryThreshold" to repo.masteryThreshold.value.toString(),
        "fontScale" to notes.fontScale.value.toString(),
        "timetablePeriods" to PeriodTime.encode(settings.periods.value),
        "timetableWeekend" to settings.timetableWeekend.value.toString(),
        "timetableTeacher" to settings.timetableTeacher.value.toString(),
    )

    private fun importSettings(m: Map<String, String>) {
        m["themeMode"]?.let { v -> ThemeMode.entries.firstOrNull { it.name == v }?.let(settings::setThemeMode) }
        m["dynamicColor"]?.toBooleanStrictOrNull()?.let(settings::setDynamicColor)
        m["themeColor"]?.let { v -> ThemeColor.entries.firstOrNull { it.name == v }?.let(settings::setThemeColor) }
        m["pureBlack"]?.toBooleanStrictOrNull()?.let(settings::setPureBlack)
        m["quizCount"]?.toIntOrNull()?.takeIf { it >= 0 }?.let(settings::setQuizCount)
        m["soundEnabled"]?.toBooleanStrictOrNull()?.let(settings::setSoundEnabled)
        m["soundStyle"]?.let { v -> SoundStyle.entries.firstOrNull { it.name == v }?.let(settings::setSoundStyle) }
        m["soundVolume"]?.toFloatOrNull()?.let(settings::setSoundVolume)
        m["hapticsEnabled"]?.toBooleanStrictOrNull()?.let(settings::setHapticsEnabled)
        m["shuffleOptions"]?.toBooleanStrictOrNull()?.let(settings::setShuffleOptions)
        m["masteryThreshold"]?.toIntOrNull()?.takeIf { it in 1..10 }?.let(repo::setMasteryThreshold)
        m["fontScale"]?.toFloatOrNull()?.let(notes::setFontScale)
        PeriodTime.decode(m["timetablePeriods"])?.let { settings.setPeriods(PeriodTime.migrate(it)) }
        m["timetableWeekend"]?.toBooleanStrictOrNull()?.let(settings::setTimetableWeekend)
        m["timetableTeacher"]?.toBooleanStrictOrNull()?.let(settings::setTimetableTeacher)
    }
}
