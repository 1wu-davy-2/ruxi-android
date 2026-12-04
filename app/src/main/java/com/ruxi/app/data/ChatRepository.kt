package com.ruxi.app.data

import androidx.room.withTransaction
import com.ruxi.core.database.RuxiDatabase
import com.ruxi.core.database.entity.ConversationEntity
import com.ruxi.core.database.entity.MessageEntity
import kotlinx.coroutines.flow.Flow
import java.util.UUID

class ChatRepository(private val database: RuxiDatabase) {

    private val dao = database.chatDao()

    suspend fun ensureConversation(roleCardId: String, model: String): ConversationEntity {
        val existing = dao.conversationForRole(roleCardId)
        if (existing != null) return existing
        val now = System.currentTimeMillis()
        val conversation = ConversationEntity(
            id = UUID.randomUUID().toString(),
            roleCardId = roleCardId,
            title = "",
            model = model,
            createdAt = now,
            updatedAt = now
        )
        dao.upsertConversation(conversation)
        return conversation
    }

    fun messages(conversationId: String): Flow<List<MessageEntity>> = dao.observeMessages(conversationId)

    suspend fun conversation(conversationId: String) = dao.conversationById(conversationId)

    suspend fun updateContextUsage(conversationId: String, used: Int, limit: Int) =
        dao.updateContextUsage(conversationId, used, limit)

    suspend fun recent(conversationId: String, limit: Int): List<MessageEntity> =
        dao.recentMessages(conversationId, limit).reversed()

    suspend fun append(conversationId: String, role: String, content: String): MessageEntity {
        val now = System.currentTimeMillis()
        val message = MessageEntity(
            id = UUID.randomUUID().toString(),
            conversationId = conversationId,
            role = role,
            content = content,
            tokenCount = 0,
            createdAt = now,
            updatedAt = now,
            dirty = true
        )
        database.withTransaction {
            dao.insertMessage(message)
            dao.touchConversation(conversationId, now)
        }
        return message
    }

    fun conversations() = dao.observeConversations()

    suspend fun pendingConversations(limit: Int = 100) = dao.pendingConversations(limit)

    suspend fun pendingMessages(limit: Int = 300) = dao.pendingMessages(limit)

    suspend fun roleName(roleCardId: String) = dao.roleName(roleCardId)

    suspend fun markSynced(conversationIds: List<String>, messageIds: List<String>) {
        database.withTransaction {
            if (conversationIds.isNotEmpty()) dao.markConversationsSynced(conversationIds)
            if (messageIds.isNotEmpty()) dao.markMessagesSynced(messageIds)
        }
    }

    suspend fun clear(conversationId: String) {
        val now = System.currentTimeMillis()
        database.withTransaction {
            dao.clearMessages(conversationId)
            dao.touchConversation(conversationId, now)
        }
    }
}
