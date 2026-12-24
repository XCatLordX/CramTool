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

/** 一節課的時間（一天中的分鐘數） */
data class PeriodTime(val start: Int, val end: Int) {
    val label: String get() = "${fmt(start)}–${fmt(end)}"
    companion object {
        fun fmt(m: Int) = "%d:%02d".format(m / 60, m % 60)

        /** 預設：台灣常見的上課時間，8:10 開始，每節 50 分鐘、下課 10 分鐘，中午休息 */
        val DEFAULT: List<PeriodTime> = listOf(
            490 to 540, 550 to 600, 610 to 660, 670 to 720,
            790 to 840, 850 to 900, 910 to 960, 970 to 1020,
        ).map { PeriodTime(it.first, it.second) }

        fun encode(list: List<PeriodTime>) = list.joinToString(",") { "${it.start}-${it.end}" }
        fun decode(s: String?): List<PeriodTime>? = s?.split(",")?.mapNotNull { part ->
            val n = part.split("-").mapNotNull { it.trim().toIntOrNull() }
            if (n.size != 2 || n[0] !in 0 until 1440 || n[1] !in 0..1440) null else PeriodTime(n[0], n[1])
        }?.takeIf { it.isNotEmpty() }

        /** 新增一節：接在最後一節後面，下課 10 分鐘、上 50 分鐘 */
        fun next(list: List<PeriodTime>): PeriodTime {
            val last = list.lastOrNull() ?: return PeriodTime(490, 540)
            val s = (last.end + 10).coerceAtMost(1380)
            return PeriodTime(s, (s + 50).coerceAtMost(1439))
        }
    }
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

/** 課表：存資料庫；儲存前檢查同一天的節次不重疊 */
class TimetableRepository(db: AppDatabase) {
    private val dao = db.timetableDao()
    fun observeAll() = dao.observeAll()
    suspend fun get(id: Long) = dao.get(id)

    /** 回傳衝突的課（有衝突時不儲存）；null = 已儲存 */
    suspend fun save(e: TimetableEntity): TimetableEntity? {
        dao.getAll().firstOrNull { e.overlaps(it) }?.let { return it }
        if (e.id == 0L) dao.insert(e) else dao.update(e)
        return null
    }

    suspend fun delete(id: Long) = dao.delete(id)
}
