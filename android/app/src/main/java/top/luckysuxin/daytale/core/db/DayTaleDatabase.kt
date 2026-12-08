package top.luckysuxin.daytale.core.db

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

/**
 * Version 1 starts with both tables because they were designed together; every
 * later change ships a Migration, never a destructive fallback (Technical-Spec
 * §7.1-4). Local rows are the user's only copy of an unbacked moment.
 */
@Database(entities = [MomentRecord::class, PhotoRef::class], version = 2, exportSchema = true)
abstract class DayTaleDatabase : RoomDatabase() {

    abstract fun moments(): MomentDao

    companion object {
        /**
         * v1 → v2 keeps every row: backups need to remember why a photo failed,
         * and the local library is the user's only copy until it is backed up.
         */
        val MIGRATION_1_2 = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE photo_refs ADD COLUMN failureReason TEXT")
            }
        }

        fun open(context: Context): DayTaleDatabase =
            Room.databaseBuilder(context, DayTaleDatabase::class.java, "daytale.db")
                .addMigrations(MIGRATION_1_2)
                .build()
    }
}
