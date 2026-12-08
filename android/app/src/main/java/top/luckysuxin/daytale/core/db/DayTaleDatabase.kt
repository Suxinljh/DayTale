package top.luckysuxin.daytale.core.db

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

/**
 * Version 1 starts with both tables because they were designed together; every
 * later change ships a Migration, never a destructive fallback (Technical-Spec
 * §7.1-4). Local rows are the user's only copy of an unbacked moment.
 */
@Database(entities = [MomentRecord::class, PhotoRef::class], version = 1, exportSchema = true)
abstract class DayTaleDatabase : RoomDatabase() {

    abstract fun moments(): MomentDao

    companion object {
        fun open(context: Context): DayTaleDatabase =
            Room.databaseBuilder(context, DayTaleDatabase::class.java, "daytale.db").build()
    }
}
