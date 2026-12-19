package com.cramtool.app

import kotlinx.coroutines.flow.MutableStateFlow

/** 一次刷題的設定：要做哪些題目（已排序） */
data class QuizRequest(
    val title: String,
    val questionIds: List<Long>,
    /** 錯題複習模式：結果頁會顯示移出錯題本的題數 */
    val isReview: Boolean = false,
    /** 從筆記小節小測驗進入：結果頁顯示「繼續下一節」 */
    val lessonNoteId: Long? = null,
)

/** 一次模擬考的設定 */
data class ExamRequest(
    val bankId: Long,
    val bankName: String,
    val questionIds: List<Long>,
    /** 0 = 不限時 */
    val timeLimitSec: Int,
    val shuffleOptions: Boolean,
)

/** 畫面間傳遞較大資料用的簡單記憶體存放區 */
object SessionStore {
    var quiz: QuizRequest? = null
    var exam: ExamRequest? = null
    /** 由分享／開啟檔案帶進來、等待匯入的文字 */
    val pendingImport = MutableStateFlow<String?>(null)
    /** 已判定為筆記、等待新增筆記畫面接收的文字 */
    val pendingNote = MutableStateFlow<String?>(null)
    /** 由分享／開啟方式帶進來、等待匯入的 PDF／Word／PPT */
    val pendingDocument = MutableStateFlow<android.net.Uri?>(null)
    /** 小節小測驗做完按「繼續下一節」：記下筆記 id，閱讀器回來後翻到下一節 */
    val lessonAdvance = MutableStateFlow<Long?>(null)
    /** 每題上次顯示的選項順序：下次出題時避開，確保位置有變 */
    val lastOptionOrder = mutableMapOf<Long, List<Int>>()

    /** 分享進來的文字看起來像題庫 JSON 嗎？否則當作筆記 */
    fun looksLikeQuestionBank(text: String): Boolean {
        if (runCatching { com.cramtool.app.importer.QuestionParser.parse(text) }.isSuccess) return true
        val t = text.trimStart()
        return (t.startsWith("{") || t.startsWith("[") || t.startsWith("```json")) && text.contains("\"question")
    }
}
