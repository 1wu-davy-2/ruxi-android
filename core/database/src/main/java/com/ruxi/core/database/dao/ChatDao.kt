package com.ruxi.core.database.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import com.ruxi.core.database.entity.ConversationEntity
import com.ruxi.core.database.entity.MessageEntity
import kotlinx.coroutines.flow.Flow

data class ConversationSummary(
    val id: String,
    val roleCardId: String,
    val roleName: String,
    val title: String,
    val updatedAt: Long,
    val lastMessage: String?
)

@Dao
interface ChatDao {

    @Query(
        """
        SELECT c.id AS id, c.roleCardId AS roleCardId,
               COALESCE(r.name, '未命名角色') AS roleName,
               c.title AS title, c.updatedAt AS updatedAt,
               (SELECT m.content FROM messages m WHERE m.conversationId = c.id
                ORDER BY m.createdAt DESC LIMIT 1) AS lastMessage
        FROM conversations c LEFT JOIN role_cards r ON r.id = c.roleCardId
        WHERE c.deletedAt IS NULL
        ORDER BY c.updatedAt DESC
        """
    )
    fun observeConversations(): Flow<List<ConversationSummary>>

    @Query("SELECT * FROM conversations WHERE roleCardId = :roleCardId ORDER BY updatedAt DESC LIMIT 1")
    suspend fun conversationForRole(roleCardId: String): ConversationEntity?

    @Query("SELECT * FROM conversations WHERE id = :id")
    suspend fun conversationById(id: String): ConversationEntity?

    @Query("SELECT name FROM role_cards WHERE id = :id")
    suspend fun roleName(id: String): String?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertConversation(conversation: ConversationEntity)

    @Query("UPDATE conversations SET updatedAt = :timestamp, dirty = 1 WHERE id = :conversationId")
    suspend fun touchConversation(conversationId: String, timestamp: Long)

    @Query("SELECT * FROM messages WHERE conversationId = :conversationId ORDER BY createdAt ASC")
    fun observeMessages(conversationId: String): Flow<List<MessageEntity>>

    @Query(
        "SELECT * FROM messages WHERE conversationId = :conversationId " +
            "AND compacted = 0 AND deletedAt IS NULL ORDER BY createdAt DESC LIMIT :limit"
    )
    suspend fun recentMessages(conversationId: String, limit: Int): List<MessageEntity>

    @Query(
        "SELECT * FROM messages WHERE conversationId = :conversationId " +
            "AND compacted = 0 AND deletedAt IS NULL ORDER BY createdAt ASC"
    )
    suspend fun activeMessages(conversationId: String): List<MessageEntity>

    @Query("UPDATE messages SET compacted = 1, dirty = 1 WHERE id IN (:ids)")
    suspend fun markCompacted(ids: List<String>)

    @Query("UPDATE messages SET compacted = 0, dirty = 1 WHERE conversationId = :conversationId")
    suspend fun restoreCompacted(conversationId: String)

    @Query(
        "UPDATE conversations SET contextUsed = :used, contextLimit = :limit, " +
            "dirty = 1 WHERE id = :conversationId"
    )
    suspend fun updateContextUsage(conversationId: String, used: Int, limit: Int)

    @Query(
        "UPDATE conversations SET contextUsed = :used, compactBoundaryAt = :boundary, " +
            "summary = :summary, dirty = 1 WHERE id = :conversationId"
    )
    suspend fun saveCompaction(
        conversationId: String,
        used: Int,
        boundary: Long,
        summary: String
    )

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertMessage(message: MessageEntity)

    @Query("SELECT COUNT(*) FROM messages WHERE conversationId = :conversationId")
    suspend fun countMessages(conversationId: String): Int

    @Query("DELETE FROM messages WHERE conversationId = :conversationId")
    suspend fun clearMessages(conversationId: String)

    @Query("SELECT * FROM conversations WHERE dirty = 1 LIMIT :limit")
    suspend fun pendingConversations(limit: Int): List<ConversationEntity>

    @Query("SELECT * FROM messages WHERE dirty = 1 LIMIT :limit")
    suspend fun pendingMessages(limit: Int): List<MessageEntity>

    @Query("UPDATE conversations SET dirty = 0 WHERE id IN (:ids)")
    suspend fun markConversationsSynced(ids: List<String>)

    @Query("UPDATE messages SET dirty = 0 WHERE id IN (:ids)")
    suspend fun markMessagesSynced(ids: List<String>)

    @Query("SELECT COUNT(*) FROM role_cards")
    suspend fun countRoles(): Int
}
