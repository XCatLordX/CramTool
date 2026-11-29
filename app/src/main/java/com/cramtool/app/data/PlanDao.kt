package com.cramtool.app.data

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

@Dao
interface PlanDao {
    @Query("SELECT * FROM plans WHERE date BETWEEN :from AND :to ORDER BY date, timeMinutes IS NOT NULL, timeMinutes, id")
    fun observeRange(from: Long, to: Long): Flow<List<PlanEntity>>

    /** 尚未完成、今天以後的計畫 */
    @Query("SELECT * FROM plans WHERE done = 0 AND date >= :today ORDER BY date, timeMinutes IS NOT NULL, timeMinutes, id LIMIT :limit")
    fun observeUpcoming(today: Long, limit: Int = 30): Flow<List<PlanEntity>>

    @Query("SELECT * FROM plans WHERE id = :id")
    suspend fun get(id: Long): PlanEntity?

    @Query("SELECT * FROM plans")
    suspend fun getAll(): List<PlanEntity>

    @Insert
    suspend fun insert(p: PlanEntity): Long

    @Update
    suspend fun update(p: PlanEntity)

    @Query("DELETE FROM plans WHERE id = :id")
    suspend fun delete(id: Long)

    @Query("DELETE FROM plans")
    suspend fun deleteAll()

    @Query("SELECT calendarEventId FROM plans WHERE calendarEventId IS NOT NULL")
    fun observeSyncedEventIds(): Flow<List<Long>>
}
