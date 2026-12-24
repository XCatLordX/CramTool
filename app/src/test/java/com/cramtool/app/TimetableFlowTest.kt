package com.cramtool.app

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextInput
import com.cramtool.app.data.BackupCodec
import com.cramtool.app.data.PeriodTime
import com.cramtool.app.data.ThemeColor
import com.cramtool.app.data.TimetableEntity
import com.cramtool.app.data.ThemeMode
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import java.time.LocalDate

/** 課表：從計畫頁進入 → 點空堂新增 → 連堂 → 時間衝突 → 刪除 → 設定節數與週末 → 備份 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w400dp-h860dp-xhdpi")
class TimetableFlowTest {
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
                File("build/screenshots/timetable_$name.png").outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
            }
        }
    }
    private fun waitText(t: String) = rule.waitUntil(10_000) {
        rule.onAllNodesWithText(t, substring = true, useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty()
    }
    private fun waitDesc(t: String) = rule.waitUntil(10_000) {
        rule.onAllNodesWithContentDescription(t, substring = true).fetchSemanticsNodes().isNotEmpty()
    }
    private fun clickDesc(t: String) { waitDesc(t); rule.onAllNodesWithContentDescription(t, substring = true).onFirst().performClick() }

    @Test fun editAndViewTimetable() {
        rule.onNodeWithText("計畫").performClick()
        waitText("還沒有課表，點這裡建立")
        rule.onNodeWithText("還沒有課表，點這裡建立").performClick()
        waitText("點格子就能加入課程")

        // 點星期一第 1 節的空堂 → 新增「生物」，連堂 2 節、森林綠
        clickDesc("星期一第1節：空堂")
        waitText("新增課程")
        rule.onAllNodesWithText("課程名稱", substring = true).onFirst().performTextInput("生物")
        rule.onAllNodesWithText("教室").onFirst().performTextInput("A101")
        rule.onNodeWithContentDescription("多一節").performClick()
        waitText("第 1–2 節 · 8:10–10:00")
        rule.onNodeWithContentDescription("課程顏色：森林綠").performClick()
        rule.onNodeWithText("儲存").performClick()
        waitDesc("星期一第1–2節：生物，A101")
        val bio = runBlocking { app.timetable.observeAll().first().single() }
        assertEquals(2, bio.span); assertEquals(ThemeColor.GREEN.name, bio.color)

        // 星期一第 2 節加「化學」：和生物同時段 → 允許，並排顯示
        clickDesc("星期一第3節：空堂")
        waitText("新增課程")
        rule.onAllNodesWithText("課程名稱", substring = true).onFirst().performTextInput("化學")
        rule.onNodeWithContentDescription("上一節").performClick()
        waitText("第 2 節")
        waitText("和「生物」同時段，課表上會並排顯示")
        rule.onNodeWithText("儲存").performClick()
        waitDesc("星期一第2節：化學")
        waitDesc("星期一第1–2節：生物")
        // 並排：兩堂課各佔半欄寬
        val bioNode = rule.onAllNodesWithContentDescription("：生物", substring = true).onFirst().fetchSemanticsNode()
        val chemNode = rule.onAllNodesWithContentDescription("：化學", substring = true).onFirst().fetchSemanticsNode()
        assertTrue("應該並排", chemNode.boundsInRoot.left >= bioNode.boundsInRoot.right - 1f)
        waitDesc("星期一第3節：空堂")
        shot("01_grid")

        // 編輯生物 → 刪除
        clickDesc("星期一第1–2節：生物")
        waitText("編輯課程")
        waitText("A101")
        rule.onNode(hasScrollAction()).performScrollToNode(androidx.compose.ui.test.hasText("刪除這堂課"))
        rule.onNodeWithText("刪除這堂課").performClick()
        waitText("刪除課程？")
        rule.onNodeWithText("刪除").performClick()
        waitDesc("星期一第1節：空堂")
        assertEquals(listOf("化學"), runBlocking { app.timetable.observeAll().first().map { it.title } })

        // 設定：顯示週末、多一節
        rule.onNodeWithContentDescription("課表設定").performClick()
        waitText("每節上課時間（共 10 節）")
        rule.onNodeWithText("顯示星期六、日").performClick()
        rule.onNode(hasScrollAction()).performScrollToNode(androidx.compose.ui.test.hasText("新增一節"))
        rule.onNodeWithText("新增一節").performClick()
        waitText("共 11 節")
        assertEquals(PeriodTime(1110, 1160, "11"), app.settings.periods.value.last())
        shot("02_settings")
        rule.onNodeWithContentDescription("返回").performClick()
        waitDesc("星期六第11節：空堂")
        waitDesc("星期日第1節：空堂")

        // 備份：課表與節次設定都帶得走
        val json = runBlocking { BackupCodec.encode(app.backup.export("test")) }
        val file = BackupCodec.decode(json)
        assertEquals(1, file.timetable.size)
        assertEquals("化學", file.timetable[0].title)
        app.settings.setPeriods(PeriodTime.DEFAULT)
        runBlocking { app.backup.restore(file, replace = true) }
        assertEquals(11, app.settings.periods.value.size)
        assertEquals(1, runBlocking { app.timetable.observeAll().first().size })
        // 合併還原：完全相同的課不會重複加入
        runBlocking { app.backup.restore(file, replace = false) }
        assertEquals(1, runBlocking { app.timetable.observeAll().first().size })
    }

    @Test fun todayCardAndOverlapAllowed() {
        val today = LocalDate.now().dayOfWeek.value
        runBlocking {
            app.timetable.save(TimetableEntity(day = today, period = 1, span = 2, title = "英文", room = "B203"))
            app.timetable.save(TimetableEntity(day = today, period = 2, title = "數學"))   // 同時段也可以
        }
        assertEquals(2, runBlocking { app.timetable.getAll().size })
        rule.onNodeWithText("計畫").performClick()
        waitText("課表 · 今天 2 堂課")
        rule.onNodeWithContentDescription("課表").performClick()
        waitText("今天（星期")
        waitText("第 1–2 節 · 8:10–10:00 · B203")
        waitText("第 2 節 · 9:10–10:00")
    }

    /** 老師名稱：預設顯示，設定裡可以關掉，備份帶著走 */
    @Test fun teacherNameToggle() {
        runBlocking { app.timetable.save(TimetableEntity(day = 1, period = 1, title = "微積分", room = "新生 101", teacher = "陳老師")) }
        assertTrue(app.settings.timetableTeacher.value)
        rule.onNodeWithText("計畫").performClick()
        waitText("課表")
        rule.onNodeWithContentDescription("課表").performClick()
        waitDesc("星期一第1節：微積分，新生 101，陳老師")
        rule.onNodeWithContentDescription("課表設定").performClick()
        rule.onNodeWithText("顯示老師名稱").performClick()
        rule.waitUntil(5_000) { !app.settings.timetableTeacher.value }
        rule.onNodeWithContentDescription("返回").performClick()
        waitDesc("星期一第1節：微積分，新生 101")
        assertTrue(rule.onAllNodesWithContentDescription("陳老師", substring = true).fetchSemanticsNodes().isEmpty())
        assertTrue(rule.onAllNodesWithText("陳老師", substring = true).fetchSemanticsNodes().isEmpty())
        val file = BackupCodec.decode(runBlocking { BackupCodec.encode(app.backup.export("t")) })
        assertEquals("false", file.settings["timetableTeacher"])
        rule.runOnUiThread { app.settings.setTimetableTeacher(true) }
        runBlocking { app.backup.restore(file, replace = true) }
        assertTrue(!app.settings.timetableTeacher.value)
    }

    /** 台大預設節次；換成完整節次（0–10、A–D）時課跟著節次名稱走 */
    @Test fun ntuPeriodsAndPreset() {
        val p = app.settings.periods.value
        assertEquals(10, p.size)
        assertEquals(PeriodTime(620, 670, "3"), p[2])          // 第 3 節 10:20–11:10
        assertEquals(PeriodTime(1050, 1100, "10"), p.last())   // 第 10 節 17:30–18:20
        // 舊版預設 → 自動換成台大
        assertEquals(PeriodTime.DEFAULT, PeriodTime.migrate(PeriodTime.decode("490-540,550-600,610-660,670-720,790-840,850-900,910-960,970-1020")!!))
        assertEquals(PeriodTime.NTU_FULL, PeriodTime.decode(PeriodTime.encode(PeriodTime.NTU_FULL)))
        runBlocking { app.timetable.save(TimetableEntity(day = 2, period = 3, span = 2, title = "普通化學")) }

        rule.onNodeWithText("計畫").performClick()
        waitText("課表")
        rule.onNodeWithContentDescription("課表").performClick()
        waitDesc("星期二第3–4節：普通化學")
        rule.onNodeWithContentDescription("課表設定").performClick()
        rule.onNode(hasScrollAction()).performScrollToNode(androidx.compose.ui.test.hasText("台大完整節次", substring = true))
        rule.onNodeWithText("台大完整節次", substring = true).performClick()
        waitText("共 15 節")
        rule.waitUntil(5_000) { runBlocking { app.timetable.getAll().single().period } == 4 }
        rule.onNodeWithContentDescription("返回").performClick()
        waitDesc("星期二第3–4節：普通化學")   // 名稱不變，位置往下一格（前面多了第 0 節）
        waitDesc("星期一第0節：空堂")
        waitDesc("星期一第A節：空堂")
        waitDesc("星期一第D節：空堂")
        shot("05_ntu_full")
    }

    /** 截圖用：排一週的課，淺色＋深色 */
    @Test fun screenshotsFullWeek() {
        val rows = listOf(
            Triple(1, 1, "國文") to ThemeColor.ORANGE, Triple(1, 3, "生物") to ThemeColor.GREEN, Triple(1, 5, "英文") to ThemeColor.BLUE,
            Triple(2, 1, "數學") to ThemeColor.INDIGO, Triple(2, 3, "化學") to ThemeColor.TEAL, Triple(2, 6, "體育") to ThemeColor.BROWN,
            Triple(3, 2, "物理") to ThemeColor.PURPLE, Triple(3, 5, "生物實驗") to ThemeColor.GREEN, Triple(4, 1, "英文") to ThemeColor.BLUE,
            Triple(4, 3, "歷史") to ThemeColor.PINK, Triple(3, 5, "社團") to ThemeColor.ORANGE, Triple(5, 1, "數學") to ThemeColor.INDIGO, Triple(5, 4, "地理") to ThemeColor.GRAY,
        )
        runBlocking {
            rows.forEach { (k, c) ->
                val span = if (k.third.endsWith("實驗") || k.third == "生物" || k.third == "數學") 2 else 1
                app.timetable.save(TimetableEntity(day = k.first, period = k.second, span = span, title = k.third, room = "A10${k.first}", color = c.name))
            }
        }
        rule.onNodeWithText("計畫").performClick()
        waitText("課表")
        rule.onNodeWithContentDescription("課表").performClick()
        waitDesc("星期三第5–6節：生物實驗")
        shot("03_week_light")
        rule.runOnUiThread { app.settings.setThemeMode(ThemeMode.DARK) }
        waitDesc("星期三第5–6節：生物實驗")
        shot("04_week_dark")
        rule.runOnUiThread { app.settings.setThemeMode(ThemeMode.SYSTEM) }
        assertTrue(rule.onAllNodesWithContentDescription("空堂", substring = true).fetchSemanticsNodes().isNotEmpty())
    }
}
