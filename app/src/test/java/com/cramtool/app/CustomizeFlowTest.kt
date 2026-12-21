package com.cramtool.app

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import com.cramtool.app.data.ThemeColor
import com.cramtool.app.importer.QuestionParser
import com.cramtool.app.ui.theme.darkSchemeFor
import com.cramtool.app.ui.theme.lightSchemeFor
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/** 自訂刷題題數、自選主題色與純黑深色 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w400dp-h860dp-xhdpi")
class CustomizeFlowTest {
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
                File("build/screenshots/customize_$name.png").outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
            }
        }
    }
    private fun has(t: String) = rule.onAllNodesWithText(t, substring = true, useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty()
    private fun waitText(t: String) {
        try { rule.waitUntil(10_000) { has(t) } } catch (e: Throwable) { shot("FAILED"); throw AssertionError("等不到「$t」", e) }
    }

    @Test fun customQuestionCount() {
        runBlocking {
            val sample = listOf("../samples/sample_bank.json", "samples/sample_bank.json").map(::File).first { it.exists() }
            app.repository.importQuestions("資料結構", "", QuestionParser.parse(sample.readText()).questions, null)
        }
        waitText("資料結構")
        rule.onNodeWithText("資料結構").performClick()
        waitText("章節範圍")
        rule.onNodeWithText("自訂").performClick()
        waitText("下次開題庫會沿用")
        // 預設 20 題但只有 8 題 → 從 8 開始；按 −5 → 3
        rule.onNodeWithText("−5").performClick()
        waitText("開始刷題（3 題）")
        assertEquals(3, app.settings.quizCount.value)
        rule.onNodeWithContentDescription("多一題").performClick()
        waitText("開始刷題（4 題）")
        rule.onNodeWithContentDescription("少一題").performClick()
        waitText("開始刷題（3 題）")
        shot("02_count_custom")
        rule.onNodeWithText("開始刷題", substring = true).performClick()
        waitText("1 / 3")

        // 超過題庫題數 → 全部出完
        app.settings.setQuizCount(0)
        assertEquals(0, app.settings.quizCount.value)
    }

    @Test fun themeColorAndPureBlack() {
        val s = app.settings
        rule.onNodeWithContentDescription("設定").performClick()
        waitText("主題色")
        rule.onNodeWithContentDescription("主題色：櫻花粉").performClick()
        rule.waitForIdle()
        assertEquals(ThemeColor.PINK, s.themeColor.value)
        assertFalse(s.dynamicColor.value)
        shot("03_pink_light")
        rule.onNodeWithText("深色").performClick()
        rule.onNode(hasScrollAction()).performScrollToNode(hasContentDescription("主題色：青綠"))
        rule.onNodeWithContentDescription("主題色：青綠").performClick()
        rule.onNodeWithText("純黑深色模式").performClick()
        rule.waitForIdle()
        assertTrue(s.pureBlack.value)
        assertEquals(ThemeColor.TEAL, s.themeColor.value)
        shot("04_teal_black")
        // 桌布配色：切回動態色彩
        rule.onNodeWithContentDescription("主題色：桌布").performClick()
        rule.waitForIdle()
        assertTrue(s.dynamicColor.value)
    }

    @Test fun everyPaletteBuildsReadableSchemes() {
        ThemeColor.entries.forEach { c ->
            val l = lightSchemeFor(c)
            assertEquals(Color(c.light), l.primary)
            assertEquals(Color.White, l.onPrimary)
            val d = darkSchemeFor(c, pureBlack = true)
            assertEquals(Color(c.dark), d.primary)
            assertEquals(Color.Black, d.background)
            assertTrue(darkSchemeFor(c, pureBlack = false).background != Color.Black)
        }
    }
}
