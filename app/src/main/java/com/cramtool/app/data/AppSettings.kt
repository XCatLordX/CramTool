package com.cramtool.app.data

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

enum class ThemeMode(val label: String) { SYSTEM("跟隨系統"), LIGHT("淺色"), DARK("深色") }

/** 主題色（light / dark 兩種主色）；未開啟「依桌布配色」時使用 */
enum class ThemeColor(val label: String, val light: Long, val dark: Long) {
    INDIGO("靛藍", 0xFF3949AB, 0xFF9FA8DA),
    BLUE("海洋藍", 0xFF1565C0, 0xFF90CAF9),
    TEAL("青綠", 0xFF00796B, 0xFF80CBC4),
    GREEN("森林綠", 0xFF2E7D32, 0xFFA5D6A7),
    ORANGE("暖橘", 0xFFE65100, 0xFFFFB74D),
    PINK("櫻花粉", 0xFFC2185B, 0xFFF48FB1),
    PURPLE("葡萄紫", 0xFF6A1B9A, 0xFFCE93D8),
    BROWN("咖啡", 0xFF6D4C41, 0xFFBCAAA4),
    GRAY("石墨灰", 0xFF455A64, 0xFFB0BEC5),
}

enum class SoundStyle(val label: String, val desc: String) {
    BRIGHT("清脆", "明亮俐落的提示音"),
    SOFT("柔和", "木琴般溫和的音色"),
    RETRO("復古 8-bit", "電玩風格的方波音效"),
}

/** App 層級設定（SharedPreferences），以 StateFlow 讓畫面即時更新 */
class AppSettings(context: Context) {
    private val prefs = context.getSharedPreferences("settings", Context.MODE_PRIVATE)

    private fun <T> pref(initial: T, save: (T) -> Unit): Pair<MutableStateFlow<T>, (T) -> Unit> {
        val flow = MutableStateFlow(initial)
        return flow to { v: T -> save(v); flow.value = v }
    }

    private val theme = pref(enumOr(prefs.getString(K_THEME, null), ThemeMode.SYSTEM)) { prefs.edit().putString(K_THEME, it.name).apply() }
    val themeMode: StateFlow<ThemeMode> = theme.first
    fun setThemeMode(v: ThemeMode) = theme.second(v)

    private val dynamic = pref(prefs.getBoolean(K_DYNAMIC, true)) { prefs.edit().putBoolean(K_DYNAMIC, it).apply() }
    val dynamicColor: StateFlow<Boolean> = dynamic.first
    fun setDynamicColor(v: Boolean) = dynamic.second(v)

    private val color = pref(enumOr(prefs.getString(K_COLOR, null), ThemeColor.INDIGO)) { prefs.edit().putString(K_COLOR, it.name).apply() }
    val themeColor: StateFlow<ThemeColor> = color.first
    fun setThemeColor(v: ThemeColor) = color.second(v)

    /** 深色模式用純黑背景（OLED 螢幕省電、對比更高） */
    private val black = pref(prefs.getBoolean(K_PURE_BLACK, false)) { prefs.edit().putBoolean(K_PURE_BLACK, it).apply() }
    val pureBlack: StateFlow<Boolean> = black.first
    fun setPureBlack(v: Boolean) = black.second(v)

    /** 上次選的刷題題數（0 = 全部），下次開題庫沿用 */
    private val qCount = pref(prefs.getInt(K_QUIZ_COUNT, 20)) { prefs.edit().putInt(K_QUIZ_COUNT, it).apply() }
    val quizCount: StateFlow<Int> = qCount.first
    fun setQuizCount(v: Int) = qCount.second(v.coerceIn(0, 9999))

    private val sound = pref(prefs.getBoolean(K_SOUND, true)) { prefs.edit().putBoolean(K_SOUND, it).apply() }
    val soundEnabled: StateFlow<Boolean> = sound.first
    fun setSoundEnabled(v: Boolean) = sound.second(v)

    private val style = pref(enumOr(prefs.getString(K_STYLE, null), SoundStyle.BRIGHT)) { prefs.edit().putString(K_STYLE, it.name).apply() }
    val soundStyle: StateFlow<SoundStyle> = style.first
    fun setSoundStyle(v: SoundStyle) = style.second(v)

    private val volume = pref(prefs.getFloat(K_VOLUME, 0.8f)) { prefs.edit().putFloat(K_VOLUME, it).apply() }
    val soundVolume: StateFlow<Float> = volume.first
    fun setSoundVolume(v: Float) = volume.second(v.coerceIn(0f, 1f))

    private val haptics = pref(prefs.getBoolean(K_HAPTICS, true)) { prefs.edit().putBoolean(K_HAPTICS, it).apply() }
    val hapticsEnabled: StateFlow<Boolean> = haptics.first
    fun setHapticsEnabled(v: Boolean) = haptics.second(v)

    /** 自訂音效檔（App 內部儲存的路徑）；null = 使用內建風格 */
    private val customCorrectP = pref(prefs.getString(K_CUSTOM_OK, null)) { prefs.edit().putString(K_CUSTOM_OK, it).apply() }
    val customCorrect: StateFlow<String?> = customCorrectP.first
    fun setCustomCorrect(path: String?) = customCorrectP.second(path)

    private val customWrongP = pref(prefs.getString(K_CUSTOM_BAD, null)) { prefs.edit().putString(K_CUSTOM_BAD, it).apply() }
    val customWrong: StateFlow<String?> = customWrongP.first
    fun setCustomWrong(path: String?) = customWrongP.second(path)

    /** 計畫同步要寫入的日曆（CalendarContract 的 calendar id）；-1 = 尚未選擇 */
    private val calId = pref(prefs.getLong(K_CAL_ID, -1L)) { prefs.edit().putLong(K_CAL_ID, it).apply() }
    val calendarId: StateFlow<Long> = calId.first
    fun setCalendarId(v: Long) = calId.second(v)

    /** 在計畫月曆中顯示手機日曆（Google 日曆）裡的其他行程 */
    private val showEvents = pref(prefs.getBoolean(K_SHOW_EVENTS, false)) { prefs.edit().putBoolean(K_SHOW_EVENTS, it).apply() }
    val showDeviceEvents: StateFlow<Boolean> = showEvents.first
    fun setShowDeviceEvents(v: Boolean) = showEvents.second(v)

    /** 刷題時每次打亂選擇題的選項順序 */
    private val shuffleOpt = pref(prefs.getBoolean(K_SHUFFLE_OPTIONS, true)) { prefs.edit().putBoolean(K_SHUFFLE_OPTIONS, it).apply() }
    val shuffleOptions: StateFlow<Boolean> = shuffleOpt.first
    fun setShuffleOptions(v: Boolean) = shuffleOpt.second(v)

    /** 課表：每節上課時間、是否顯示週末 */
    private val periodsP = pref(PeriodTime.decode(prefs.getString(K_PERIODS, null))?.let(PeriodTime::migrate) ?: PeriodTime.DEFAULT) {
        prefs.edit().putString(K_PERIODS, PeriodTime.encode(it)).apply()
    }
    val periods: StateFlow<List<PeriodTime>> = periodsP.first
    fun setPeriods(v: List<PeriodTime>) { if (v.isNotEmpty()) periodsP.second(v.take(MAX_PERIODS)) }

    private val weekendP = pref(prefs.getBoolean(K_WEEKEND, false)) { prefs.edit().putBoolean(K_WEEKEND, it).apply() }
    val timetableWeekend: StateFlow<Boolean> = weekendP.first
    fun setTimetableWeekend(v: Boolean) = weekendP.second(v)

    private val teacherP = pref(prefs.getBoolean(K_TEACHER, true)) { prefs.edit().putBoolean(K_TEACHER, it).apply() }
    val timetableTeacher: StateFlow<Boolean> = teacherP.first
    fun setTimetableTeacher(v: Boolean) = teacherP.second(v)

    fun resetAll() {
        setThemeMode(ThemeMode.SYSTEM); setDynamicColor(true); setThemeColor(ThemeColor.INDIGO); setPureBlack(false)
        setSoundEnabled(true); setSoundStyle(SoundStyle.BRIGHT); setSoundVolume(0.8f); setHapticsEnabled(true)
        setCustomCorrect(null); setCustomWrong(null); setShuffleOptions(true)
    }

    companion object {
        private const val K_THEME = "theme_mode"
        private const val K_DYNAMIC = "dynamic_color"
        private const val K_COLOR = "theme_color"
        private const val K_PURE_BLACK = "pure_black"
        private const val K_QUIZ_COUNT = "quiz_count"
        private const val K_SOUND = "sound_enabled"
        private const val K_STYLE = "sound_style"
        private const val K_VOLUME = "sound_volume"
        private const val K_HAPTICS = "haptics_enabled"
        private const val K_CUSTOM_OK = "sound_custom_correct"
        private const val K_CUSTOM_BAD = "sound_custom_wrong"
        private const val K_CAL_ID = "plan_calendar_id"
        private const val K_SHUFFLE_OPTIONS = "shuffle_options"
        private const val K_SHOW_EVENTS = "plan_show_device_events"
        private const val K_PERIODS = "timetable_periods"
        private const val K_WEEKEND = "timetable_weekend"
        private const val K_TEACHER = "timetable_teacher"
        const val MAX_PERIODS = 16

        private inline fun <reified E : Enum<E>> enumOr(name: String?, default: E): E =
            name?.let { n -> enumValues<E>().firstOrNull { it.name == n } } ?: default
    }
}
