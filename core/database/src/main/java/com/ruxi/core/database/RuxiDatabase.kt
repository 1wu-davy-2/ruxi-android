package com.ruxi.core.database

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase
import com.ruxi.core.database.dao.ChatDao
import com.ruxi.core.database.dao.RoleCardDao
import com.ruxi.core.database.entity.ConversationEntity
import com.ruxi.core.database.entity.MessageEntity
import com.ruxi.core.database.entity.RoleCardEntity

@Database(
    entities = [RoleCardEntity::class, ConversationEntity::class, MessageEntity::class],
    version = 2,
    exportSchema = false
)
abstract class RuxiDatabase : RoomDatabase() {

    abstract fun roleCardDao(): RoleCardDao

    abstract fun chatDao(): ChatDao

    companion object {
        private val MIGRATION_1_2 = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE conversations ADD COLUMN deletedAt INTEGER")
                db.execSQL("ALTER TABLE conversations ADD COLUMN dirty INTEGER NOT NULL DEFAULT 1")
                db.execSQL("ALTER TABLE messages ADD COLUMN updatedAt INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE messages ADD COLUMN deletedAt INTEGER")
                db.execSQL("ALTER TABLE messages ADD COLUMN dirty INTEGER NOT NULL DEFAULT 1")
                db.execSQL("UPDATE messages SET updatedAt = createdAt WHERE updatedAt = 0")
            }
        }

        fun build(context: Context): RuxiDatabase =
            Room.databaseBuilder(context, RuxiDatabase::class.java, "ruxi.db")
                .addMigrations(MIGRATION_1_2)
                .build()
    }
}
