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

    suspend fun recent(conversationId: String, limit: Int): List<MessageEntity> =
        dao.recentMessages(conversationId, limit).reversed()

    suspend fun append(conversationId: String, role: String, content: String): MessageEntity {
        val message = MessageEntity(
            id = UUID.randomUUID().toString(),
            conversationId = conversationId,
            role = role,
            content = content,
            tokenCount = 0,
            createdAt = System.currentTimeMillis()
        )
        database.withTransaction {
            dao.insertMessage(message)
            dao.touchConversation(conversationId, message.createdAt)
        }
        return message
    }

    suspend fun clear(conversationId: String) {
        database.withTransaction {
            dao.clearMessages(conversationId)
            dao.touchConversation(conversationId, System.currentTimeMillis())
        }
    }
}
