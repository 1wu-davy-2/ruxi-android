package com.ruxi.core.database

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import com.ruxi.core.database.dao.ChatDao
import com.ruxi.core.database.dao.RoleCardDao
import com.ruxi.core.database.entity.ConversationEntity
import com.ruxi.core.database.entity.MessageEntity
import com.ruxi.core.database.entity.RoleCardEntity

@Database(
    entities = [RoleCardEntity::class, ConversationEntity::class, MessageEntity::class],
    version = 1,
    exportSchema = false
)
abstract class RuxiDatabase : RoomDatabase() {

    abstract fun roleCardDao(): RoleCardDao

    abstract fun chatDao(): ChatDao

    companion object {
        fun build(context: Context): RuxiDatabase =
            Room.databaseBuilder(context, RuxiDatabase::class.java, "ruxi.db").build()
    }
}
