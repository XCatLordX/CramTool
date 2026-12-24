package com.cramtool.app.data

import android.content.Context
import androidx.room.AutoMigration
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.TypeConverters

@Database(
    entities = [BankEntity::class, QuestionEntity::class, FolderEntity::class, NoteEntity::class, AnswerLogEntity::class, ExamResultEntity::class, PlanEntity::class, TimetableEntity::class],
    version = 8,
    exportSchema = true,
    autoMigrations = [AutoMigration(from = 1, to = 2), AutoMigration(from = 2, to = 3), AutoMigration(from = 3, to = 4), AutoMigration(from = 4, to = 5), AutoMigration(from = 5, to = 6), AutoMigration(from = 6, to = 7), AutoMigration(from = 7, to = 8)],
)
@TypeConverters(Converters::class)
abstract class AppDatabase : RoomDatabase() {
    abstract fun dao(): CramDao
    abstract fun noteDao(): NoteDao
    abstract fun statsDao(): StatsDao
    abstract fun planDao(): PlanDao
    abstract fun timetableDao(): TimetableDao

    companion object {
        fun create(context: Context): AppDatabase =
            Room.databaseBuilder(context, AppDatabase::class.java, "cramtool.db").build()
    }
}
