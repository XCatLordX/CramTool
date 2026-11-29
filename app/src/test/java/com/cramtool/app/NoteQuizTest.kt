package com.cramtool.app

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextInput
import com.cramtool.app.notes.NotePrompt
import com.cramtool.app.notes.NoteQuizSync
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/** 筆記小節小測驗：同步成題庫、保留作答紀錄、讀完 → 測驗 → 繼續下一節 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w400dp-h860dp-xhdpi")
class NoteQuizTest {
    @get:Rule val rule = createAndroidComposeRule<MainActivity>()
    private val app get() = rule.activity.application as CramApp

    private fun shot(name: String) {
        rule.waitForIdle()
        runCatching {
            rule.runOnUiThread {
                val v = rule.activity.window.decorView
                val bmp = Bitmap.createBitmap(v.width, v.height, Bitmap.Config.ARGB_8888)
                v.draw(Canvas(bmp))
                File("build/screenshots").mkdirs()
                File("build/screenshots/quiz_$name.png").outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
            }
        }
    }
    private fun waitText(t: String) = rule.waitUntil(10_000) {
        rule.onAllNodesWithText(t, substring = true, useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty()
    }
    private val vlist = hasScrollAction() and SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange)

    @Test fun extractAndSyncKeepsStats() = runBlocking {
        val sections = NoteQuizSync.extract(NotePrompt.sample)
        assertEquals(listOf("4.1 堆疊（Stack）", "4.2 佇列（Queue）", "5.1 二元樹"), sections.map { it.section })
        assertEquals(listOf(3, 3, 3), sections.map { it.questions.size })
        assertTrue(sections.all { it.warnings.isEmpty() })

        val id = app.notes.createNote("範例", NotePrompt.sample, null)
        assertEquals(9, app.notes.syncQuizzes(id))
        val bankId = app.notes.getNote(id)!!.quizBankId!!
        val qs = app.repository.getQuestions(bankId)
        assertEquals("4.1 堆疊（Stack）", qs.first().chapter)
        app.repository.recordAnswer(qs.first().id, correct = false)

        // 改掉另一題的題目、刪掉 5.1 的小測驗 → 第一題的作答紀錄保留
        val edited = NotePrompt.sample
            .replace("堆疊可以從兩端存取資料。", "堆疊只能從頂端存取資料。")
            .substringBefore("### 5.1") + "### 5.1 二元樹\n沒有小測驗了"
        app.notes.updateNoteContent(id, "範例", edited)
        assertEquals(6, app.notes.syncQuizzes(id))
        val after = app.repository.getQuestions(bankId)
        assertEquals(1, after.first { it.id == qs.first().id }.attempts)
        assertTrue(after.any { it.stem == "堆疊只能從頂端存取資料。" })

        // 拿掉全部小測驗 → 自動題庫刪除
        app.notes.updateNoteContent(id, "範例", "# 範例\n沒有測驗")
        assertEquals(0, app.notes.syncQuizzes(id))
        assertNull(app.notes.getNote(id)!!.quizBankId)
        assertTrue(app.repository.getBanks().none { it.id == bankId })
    }

    @Test fun readQuizThenNextSection() {
        val noteId = runBlocking { app.notes.createNote("資料結構入門", NotePrompt.sample, null).also { app.notes.syncQuizzes(it) } }
        rule.runOnUiThread { }
        rule.onNodeWithText("筆記").performClick()
        waitText("資料結構入門")
        rule.onNodeWithText("資料結構入門").performClick()
        waitText("第 1 / 6 節")
        // 用目錄跳到 4.1
        rule.onNodeWithContentDescription("目錄").performClick()
        waitText("4.1 堆疊（Stack）")
        rule.onAllNodesWithText("4.1 堆疊（Stack）").onFirst().performClick()
        waitText("第 3 / 6 節")
        rule.onNode(vlist).performScrollToNode(hasText("開始本節小測驗", substring = true))
        shot("01_section_end")
        rule.onNodeWithText("開始本節小測驗（3 題）", substring = true, useUnmergedTree = true).performClick()

        // 作答 3 題
        waitText("1 / 3")
        rule.onNodeWithText("堆疊是空的").performClick(); rule.onNodeWithText("確認答案").performClick()
        rule.onNodeWithText("下一題").performClick()
        waitText("2 / 3")
        rule.onNodeWithText("錯誤 (X)").performClick(); rule.onNodeWithText("確認答案").performClick()
        rule.onNodeWithText("下一題").performClick()
        waitText("3 / 3")
        rule.onAllNodesWithText("你的答案").onFirst().performTextInput("lifo")
        rule.onNodeWithText("確認答案").performClick()
        rule.onNodeWithText("完成").performClick()
        waitText("練習結果")
        waitText("答對 2 / 3")
        shot("02_result")

        // 繼續下一節 → 回到筆記的 4.2
        rule.onNodeWithText("繼續下一節 →").performClick()
        waitText("第 4 / 6 節")
        waitText("4.2 佇列（Queue）")
        shot("03_next_section")
        // 4.1 已完成、做錯的題目進錯題本
        rule.waitUntil(5_000) { runBlocking { app.notes.getNote(noteId)!!.completedSet.contains("4.1 堆疊（Stack）") } }
        val wrong = runBlocking { app.repository.getQuestions(app.notes.getNote(noteId)!!.quizBankId!!).count { it.inWrongBook } }
        assertEquals(1, wrong)
    }
}
