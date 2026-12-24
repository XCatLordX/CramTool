package com.cramtool.app

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.cramtool.app.importer.QuestionParser
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/** 刷題時選項打亂：每次位置不同、正確答案字母跟著畫面走、可在設定關閉 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w400dp-h860dp-xhdpi")
class QuizShuffleTest {
    @get:Rule val rule = createAndroidComposeRule<MainActivity>()
    private val app get() = rule.activity.application as CramApp
    private val options = listOf("O(1)", "O(log n)", "O(n)", "O(n log n)")

    private fun shot(name: String) {
        rule.waitForIdle()
        runCatching {
            rule.runOnUiThread {
                val v = rule.activity.window.decorView
                val bmp = Bitmap.createBitmap(v.width, v.height, Bitmap.Config.ARGB_8888)
                v.draw(Canvas(bmp))
                File("build/screenshots").mkdirs()
                File("build/screenshots/shuffle_$name.png").outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
            }
        }
    }
    private fun has(t: String) = rule.onAllNodesWithText(t, substring = true, useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty()
    private fun waitText(t: String) {
        try { rule.waitUntil(10_000) { has(t) } } catch (e: Throwable) { shot("FAILED"); throw AssertionError("等不到「$t」", e) }
    }

    /** 第一題四個選項由上到下的原始索引 */
    private fun tops() = options.map { rule.onNodeWithText(it, useUnmergedTree = true).fetchSemanticsNode().boundsInRoot.top }
    private fun shownOrder(): List<Int> {
        // 等版面排好（四個選項位置都不同且穩定），否則還在排版時位置相同，排序會誤判成原順序
        rule.waitForIdle()
        rule.waitUntil(10_000) { runCatching { tops() }.getOrNull()?.let { it.toSet().size == options.size } == true }
        rule.mainClock.advanceTimeBy(1_000)
        rule.waitForIdle()
        val t = tops()
        return options.indices.sortedBy { t[it] }
    }

    private fun startFirstQuestion() {
        waitText("資料結構")
        if (!has("章節範圍")) rule.onNodeWithText("資料結構").performClick()
        waitText("章節範圍")
        rule.onNodeWithText("全部", substring = false).performClick()
        rule.onNodeWithText("依題號").performClick()
        rule.onNodeWithText("開始刷題", substring = true).performClick()
        waitText("1 / 8")
        waitText("O(log n)")
    }

    private fun importSample() = runBlocking {
        val sample = listOf("../samples/sample_bank.json", "samples/sample_bank.json").map(::File).first { it.exists() }
        app.repository.importQuestions("資料結構", "", QuestionParser.parse(sample.readText()).questions, null)
    }

    @Test fun optionsMoveEachTimeAndLettersFollow() {
        importSample()
        startFirstQuestion()
        val first = shownOrder()
        assertNotEquals("選項應被打亂", listOf(0, 1, 2, 3), first)
        shot("01_shuffled")

        // 答錯 → 「正確答案」顯示的是畫面上的字母
        rule.onNodeWithText("O(1)", useUnmergedTree = true).performClick()
        rule.onNodeWithText("確認答案").performClick()
        waitText("答錯了")
        val letter = 'A' + first.indexOf(1) // O(log n) 是原本的 B
        assertTrue("正確答案應顯示 ($letter)", has("($letter) O(log n)"))
        shot("02_answer_letter")

        // 結束這次練習，回到題庫再刷一次：同一題的選項位置要換
        rule.onNodeWithContentDescription("結束").performClick()
        waitText("結束本次練習")
        rule.onAllNodesWithText("結束").onLast().performClick()
        waitText("練習結果")
        rule.onNodeWithContentDescription("關閉").performClick()
        startFirstQuestion()
        val second = shownOrder()
        assertNotEquals("第二次出題位置要和上次不同", first, second)
        shot("03_second_time")
    }

    @Test fun canTurnOffInSettings() {
        app.settings.setShuffleOptions(false)
        importSample()
        startFirstQuestion()
        assertEquals(listOf(0, 1, 2, 3), shownOrder())
    }
}
