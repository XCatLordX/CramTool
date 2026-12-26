package com.cramtool.app

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.printToString
import androidx.compose.ui.test.ComposeTimeoutException
import com.cramtool.app.data.LINK_NOTE
import com.cramtool.app.data.PLAN_EXAM
import com.cramtool.app.data.PlanEntity
import kotlinx.coroutines.runBlocking
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import java.time.LocalDate

/** 學習計畫：新增 → 倒數 → 完成打勾 → 首頁倒數卡片 → 連結開啟筆記 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w400dp-h860dp-xhdpi")
class PlanFlowTest {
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
                File("build/screenshots/plan_$name.png").outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
            }
        }
    }
    // CI 機器較慢，給 20 秒；逾時時把畫面內容印進錯誤訊息，方便看 CI 上到底停在哪個畫面
    private fun waitText(t: String) = try {
        rule.waitUntil(20_000) {
            rule.onAllNodesWithText(t, substring = true, useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty()
        }
    } catch (e: ComposeTimeoutException) {
        throw AssertionError("等不到「$t」。目前畫面：\n" + rule.onRoot(useUnmergedTree = true).printToString(), e)
    }

    @Test fun planFlow() {
        val today = LocalDate.now()
        runBlocking {
            val noteId = app.notes.createNote("Ch40 講義", "# Ch40\n內容", null)
            app.plans.save(PlanEntity(title = "生物期中考", type = PLAN_EXAM, date = today.plusDays(5).toEpochDay(),
                linkType = LINK_NOTE, linkId = noteId))
        }
        // 首頁出現倒數卡片
        waitText("考試：生物期中考")
        waitText("還有 5 天")
        shot("01_home_countdown")

        // 計畫分頁：倒數、月曆
        rule.onNodeWithText("計畫").performClick()
        waitText("學習計畫")
        waitText("距離「生物期中考」")
        // 新增今天的讀書計畫
        rule.onNodeWithText("新增計畫", useUnmergedTree = true).performClick()
        waitText("新增計畫")
        rule.onAllNodesWithText("標題", substring = true).onFirst().performTextInput("讀完 Ch40 第一節")
        rule.onNodeWithText("儲存").performClick()
        waitText("讀完 Ch40 第一節")
        waitText("讀書 · 全天")
        shot("02_plan")

        // 完成打勾
        rule.onAllNodesWithText("讀完 Ch40 第一節").onFirst().assertExists()
        rule.waitForIdle()
        // 點月曆上的考試日 → 當天清單 → 點連結開啟筆記
        val exam = today.plusDays(5)
        if (exam.month != today.month) rule.onNodeWithContentDescription("下個月").performClick()
        rule.onNodeWithContentDescription("${exam.monthValue}月${exam.dayOfMonth}日，1 個計畫").performClick()
        waitText("考試 · 全天")
        rule.onAllNodesWithContentDescription("開啟連結的筆記").onFirst().performClick()
        waitText("Ch40 講義")
    }
}
