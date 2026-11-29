package com.cramtool.app.notes

import androidx.room.withTransaction
import com.cramtool.app.data.AppDatabase
import com.cramtool.app.data.BankEntity
import com.cramtool.app.data.NoteEntity
import com.cramtool.app.data.QuestionEntity
import com.cramtool.app.importer.ParseException
import com.cramtool.app.importer.ParsedQuestion
import com.cramtool.app.importer.QuestionParser

/** 一個小節的小測驗 */
data class SectionQuiz(val section: String, val questions: List<ParsedQuestion>, val warnings: List<String>)

/**
 * 筆記內嵌小測驗 ↔ 題庫同步。
 * 每個 ```quiz 區塊屬於它所在的小節（分頁標題），同步到題庫「📖 筆記名稱」，章節 = 小節標題。
 * 重新同步時以「小節＋題目文字」比對：沒變的題目保留作答紀錄。
 */
object NoteQuizSync {

    /** 從筆記內容找出各小節的小測驗 */
    fun extract(content: String): List<SectionQuiz> {
        val pages = Lesson.paginate(Markdown.parse(content))
        return pages.mapNotNull { p ->
            val raws = p.blocks.filterIsInstance<MdBlock.Quiz>()
            if (raws.isEmpty()) return@mapNotNull null
            val qs = ArrayList<ParsedQuestion>(); val warn = ArrayList<String>()
            raws.forEach { q ->
                try {
                    val r = QuestionParser.parse(q.raw)
                    qs += r.questions; warn += r.warnings
                } catch (e: ParseException) { warn += "「${p.title}」的小測驗格式錯誤：${e.message}" }
            }
            // 小測驗沿用小節名稱當章節
            SectionQuiz(p.title, qs.map { it.copy(chapter = p.title) }, warn)
        }
    }

    /** @return 題庫 id（沒有小測驗則為 null）與題目總數 */
    suspend fun sync(db: AppDatabase, note: NoteEntity): Pair<Long?, Int> {
        val quizzes = extract(note.content).filter { it.questions.isNotEmpty() }
        val cram = db.dao(); val notes = db.noteDao()
        return db.withTransaction {
            var bankId = note.quizBankId?.takeIf { cram.getBank(it) != null }
            if (quizzes.isEmpty()) {
                // 不再有小測驗：清掉自動建立的題目與題庫
                bankId?.let { cram.deleteBank(it) }
                if (note.quizBankId != null) notes.setQuizBankId(note.id, null)
                return@withTransaction null to 0
            }
            val name = "📖 ${note.title}"
            if (bankId == null) {
                bankId = cram.insertBank(BankEntity(name = name, description = "筆記「${note.title}」各小節的小測驗（自動建立）"))
            } else cram.renameBank(bankId, name)

            val existing = cram.getQuestions(bankId).associateBy { it.chapter to it.stem.trim() }
            val keep = HashSet<Long>()
            var order = 0
            quizzes.forEach { sq ->
                sq.questions.forEach { pq ->
                    val old = existing[sq.section to pq.stem.trim()]
                    if (old != null) {
                        keep += old.id
                        val upd = old.copy(type = pq.type, options = pq.options, answers = pq.answers, explanation = pq.explanation, orderInBank = order)
                        if (upd != old) cram.updateQuestion(upd)
                    } else {
                        keep += cram.insertQuestion(QuestionEntity(
                            bankId = bankId, chapter = sq.section, type = pq.type, stem = pq.stem, options = pq.options,
                            answers = pq.answers, explanation = pq.explanation, orderInBank = order,
                        ))
                    }
                    order++
                }
            }
            val removed = existing.values.map { it.id }.filter { it !in keep }
            if (removed.isNotEmpty()) cram.deleteQuestions(removed)
            if (note.quizBankId != bankId) notes.setQuizBankId(note.id, bankId)
            bankId to order
        }
    }
}
