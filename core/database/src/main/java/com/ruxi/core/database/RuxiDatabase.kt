package com.ruxi.core.database

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase
import com.ruxi.core.database.dao.AgentRunDao
import com.ruxi.core.database.dao.ChatDao
import com.ruxi.core.database.dao.ImportBatchDao
import com.ruxi.core.database.dao.KnowledgeChunkDao
import com.ruxi.core.database.dao.RoleCardDao
import com.ruxi.core.database.entity.AgentRunEntity
import com.ruxi.core.database.entity.ConversationEntity
import com.ruxi.core.database.entity.ImportBatchEntity
import com.ruxi.core.database.entity.KnowledgeChunkEntity
import com.ruxi.core.database.entity.MessageEntity
import com.ruxi.core.database.entity.RoleCardEntity

@Database(
    entities = [
        RoleCardEntity::class,
        ConversationEntity::class,
        MessageEntity::class,
        ImportBatchEntity::class,
        KnowledgeChunkEntity::class,
        AgentRunEntity::class
    ],
    version = 3,
    exportSchema = false
)
abstract class RuxiDatabase : RoomDatabase() {

    abstract fun roleCardDao(): RoleCardDao

    abstract fun chatDao(): ChatDao

    abstract fun importBatchDao(): ImportBatchDao

    abstract fun knowledgeChunkDao(): KnowledgeChunkDao

    abstract fun agentRunDao(): AgentRunDao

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

        private val MIGRATION_2_3 = object : Migration(2, 3) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE role_cards ADD COLUMN sourcePlatform TEXT NOT NULL DEFAULT ''")
                db.execSQL("ALTER TABLE role_cards ADD COLUMN importBatchId TEXT")
                db.execSQL("ALTER TABLE role_cards ADD COLUMN contextLimit INTEGER NOT NULL DEFAULT 1000000")
                db.execSQL("ALTER TABLE role_cards ADD COLUMN rawPayload TEXT NOT NULL DEFAULT ''")
                db.execSQL("ALTER TABLE conversations ADD COLUMN contextUsed INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE conversations ADD COLUMN contextLimit INTEGER NOT NULL DEFAULT 1000000")
                db.execSQL("ALTER TABLE conversations ADD COLUMN compactBoundaryAt INTEGER")
                db.execSQL("ALTER TABLE conversations ADD COLUMN summary TEXT NOT NULL DEFAULT ''")
                db.execSQL("ALTER TABLE messages ADD COLUMN compacted INTEGER NOT NULL DEFAULT 0")

                db.execSQL(
                    "CREATE TABLE IF NOT EXISTS import_batches (" +
                        "id TEXT NOT NULL PRIMARY KEY, " +
                        "sourcePlatform TEXT NOT NULL, fileName TEXT NOT NULL, " +
                        "type TEXT NOT NULL, itemCount INTEGER NOT NULL, " +
                        "charCount INTEGER NOT NULL, chunkCount INTEGER NOT NULL, " +
                        "status TEXT NOT NULL, reportJson TEXT NOT NULL, " +
                        "createdAt INTEGER NOT NULL)"
                )
                db.execSQL(
                    "CREATE TABLE IF NOT EXISTS knowledge_chunks (" +
                        "id TEXT NOT NULL PRIMARY KEY, roleCardId TEXT NOT NULL, " +
                        "batchId TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, " +
                        "content TEXT NOT NULL, tokenEstimate INTEGER NOT NULL, " +
                        "keywords TEXT NOT NULL, createdAt INTEGER NOT NULL)"
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS index_knowledge_chunks_roleCardId " +
                        "ON knowledge_chunks (roleCardId)"
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS index_knowledge_chunks_batchId " +
                        "ON knowledge_chunks (batchId)"
                )
                db.execSQL(
                    "CREATE TABLE IF NOT EXISTS agent_runs (" +
                        "id TEXT NOT NULL PRIMARY KEY, purpose TEXT NOT NULL, " +
                        "model TEXT NOT NULL, inputTokens INTEGER NOT NULL, " +
                        "outputTokens INTEGER NOT NULL, contextUsed INTEGER NOT NULL, " +
                        "contextLimit INTEGER NOT NULL, note TEXT NOT NULL, " +
                        "createdAt INTEGER NOT NULL)"
                )
            }
        }

        fun build(context: Context): RuxiDatabase =
            Room.databaseBuilder(context, RuxiDatabase::class.java, "ruxi.db")
                .addMigrations(MIGRATION_1_2, MIGRATION_2_3)
                .build()
    }
}
