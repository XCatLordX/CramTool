package com.cramtool.app.data

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

/** 週課表上的一堂課：星期幾的第幾節，可連堂（span 節） */
@Entity(tableName = "timetable", indices = [Index("day")])
data class TimetableEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    /** 1 = 星期一 … 7 = 星期日 */
    val day: Int,
    /** 第幾節（從 1 開始） */
    val period: Int,
    /** 連堂節數 */
    val span: Int = 1,
    val title: String,
    val room: String = "",
    val teacher: String = "",
    val note: String = "",
    /** ThemeColor 名稱 */
    val color: String = ThemeColor.BLUE.name,
    val createdAt: Long = System.currentTimeMillis(),
) {
    val lastPeriod: Int get() = period + span - 1
    fun overlaps(o: TimetableEntity) = o.id != id && o.day == day && o.period <= lastPeriod && period <= o.lastPeriod
    val themeColor: ThemeColor get() = ThemeColor.entries.firstOrNull { it.name == color } ?: ThemeColor.BLUE
}

/** 一節課的時間（一天中的分鐘數）；label = 節次名稱（台大的 0、A–D 節），null = 依順序編號 */
data class PeriodTime(val start: Int, val end: Int, val label: String? = null) {
    val timeLabel: String get() = "${fmt(start)}–${fmt(end)}"
    companion object {
        fun fmt(m: Int) = "%d:%02d".format(m / 60, m % 60)

        /** 台大完整節次：0、1–10、A–D */
        val NTU_FULL: List<PeriodTime> = listOf(
            "0" to (430 to 480), "1" to (490 to 540), "2" to (550 to 600), "3" to (620 to 670), "4" to (680 to 730),
            "5" to (740 to 790), "6" to (800 to 850), "7" to (860 to 910), "8" to (930 to 980), "9" to (990 to 1040),
            "10" to (1050 to 1100), "A" to (1105 to 1155), "B" to (1160 to 1210), "C" to (1215 to 1265), "D" to (1270 to 1320),
        ).map { (l, t) -> PeriodTime(t.first, t.second, l) }

        /** 預設：台大第 1–10 節（8:10–18:20） */
        val DEFAULT: List<PeriodTime> = NTU_FULL.subList(1, 11)

        /** 舊版預設（8:10 起每節 50 分、8 節）：沒改過的人自動換成新預設 */
        private val OLD_DEFAULT = listOf(490 to 540, 550 to 600, 610 to 660, 670 to 720, 790 to 840, 850 to 900, 910 to 960, 970 to 1020)
            .map { PeriodTime(it.first, it.second) }
        fun migrate(l: List<PeriodTime>) = if (l == OLD_DEFAULT) DEFAULT else l

        /** 格式："490-540@1,550-600@2"（沒有名稱就省略 @…） */
        fun encode(list: List<PeriodTime>) = list.joinToString(",") { "${it.start}-${it.end}" + (it.label?.let { l -> "@$l" } ?: "") }
        fun decode(s: String?): List<PeriodTime>? = s?.split(",")?.mapNotNull { part ->
            val label = part.substringAfter("@", "").trim().take(4).ifEmpty { null }
            val n = part.substringBefore("@").split("-").mapNotNull { it.trim().toIntOrNull() }
            if (n.size != 2 || n[0] !in 0 until 1440 || n[1] !in 0..1440) null else PeriodTime(n[0], n[1], label)
        }?.takeIf { it.isNotEmpty() }

        /** 新增一節：接在最後一節後面，下課 10 分鐘、上 50 分鐘 */
        fun next(list: List<PeriodTime>): PeriodTime {
            val last = list.lastOrNull() ?: return PeriodTime(490, 540)
            val s = (last.end + 10).coerceAtMost(1380)
            val num = last.label?.toIntOrNull()?.plus(1)?.toString()
            return PeriodTime(s, (s + 50).coerceAtMost(1439), if (last.label == null) null else num ?: nextLetter(last.label))
        }
        private fun nextLetter(l: String) = l.singleOrNull()?.takeIf { it.isLetter() && it < 'Z' }?.let { (it + 1).toString() }
    }
}

/** 第 i 節（從 1 開始）的名稱 */
fun List<PeriodTime>.labelOf(i: Int): String = getOrNull(i - 1)?.label ?: "$i"

/** 同一天時間重疊的課並排：回傳每堂課的 (第幾欄, 共幾欄) */
fun layoutLanes(dayEntries: List<TimetableEntity>): Map<Long, Pair<Int, Int>> {
    val out = HashMap<Long, Pair<Int, Int>>()
    val sorted = dayEntries.sortedWith(compareBy<TimetableEntity> { it.period }.thenByDescending { it.span }.thenBy { it.id })
    var cluster = mutableListOf<Pair<TimetableEntity, Int>>()
    var laneEnds = mutableListOf<Int>()
    var clusterEnd = 0
    fun flush() { cluster.forEach { (e, lane) -> out[e.id] = lane to laneEnds.size }; cluster = mutableListOf(); laneEnds = mutableListOf() }
    for (e in sorted) {
        if (e.period > clusterEnd) flush()
        val lane = laneEnds.indexOfFirst { it < e.period }.let { if (it < 0) { laneEnds += 0; laneEnds.size - 1 } else it }
        laneEnds[lane] = e.lastPeriod
        cluster += e to lane
        clusterEnd = maxOf(clusterEnd, e.lastPeriod)
    }
    flush()
    return out
}

val WEEKDAY_LABELS = listOf("一", "二", "三", "四", "五", "六", "日")
fun weekdayName(day: Int) = "星期" + WEEKDAY_LABELS[(day - 1).coerceIn(0, 6)]

@Dao
interface TimetableDao {
    @Query("SELECT * FROM timetable ORDER BY day, period")
    fun observeAll(): Flow<List<TimetableEntity>>

    @Query("SELECT * FROM timetable ORDER BY day, period")
    suspend fun getAll(): List<TimetableEntity>

    @Query("SELECT * FROM timetable WHERE id = :id")
    suspend fun get(id: Long): TimetableEntity?

    @Insert suspend fun insert(e: TimetableEntity): Long
    @Insert suspend fun insertAll(e: List<TimetableEntity>)
    @Update suspend fun update(e: TimetableEntity)

    @Query("DELETE FROM timetable WHERE id = :id")
    suspend fun delete(id: Long)

    @Query("DELETE FROM timetable")
    suspend fun deleteAll()
}

/** 課表：存資料庫。時間重疊的課允許（畫面上並排顯示） */
class TimetableRepository(db: AppDatabase) {
    private val dao = db.timetableDao()
    fun observeAll() = dao.observeAll()
    suspend fun get(id: Long) = dao.get(id)
    suspend fun getAll() = dao.getAll()

    suspend fun save(e: TimetableEntity) { if (e.id == 0L) dao.insert(e) else dao.update(e) }

    /** 換一套節次（例如台大 1–10 節 → 完整 0–D 節）：課依「節次名稱」對到新位置，對不到的留在原位置 */
    suspend fun remapPeriods(old: List<PeriodTime>, new: List<PeriodTime>) {
        dao.getAll().forEach { e ->
            val idx = new.indexOfFirst { it.label != null && it.label == old.getOrNull(e.period - 1)?.label }
            if (idx >= 0 && idx + 1 != e.period) dao.update(e.copy(period = idx + 1))
        }
    }

    suspend fun delete(id: Long) = dao.delete(id)
}
