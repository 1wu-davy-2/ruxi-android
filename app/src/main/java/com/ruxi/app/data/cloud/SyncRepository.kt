package com.ruxi.app.data.cloud

import com.ruxi.app.data.ChatRepository
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

class SyncRepository(
    private val chatRepository: ChatRepository,
    private val cloud: CloudAuthRepository,
    private val json: Json
) {

    suspend fun syncNow(): Result<Int> {
        if (cloud.session.value !is CloudSession.SignedIn) return Result.success(0)

        return runCatching {
            val conversations = chatRepository.pendingConversations()
            val messages = chatRepository.pendingMessages()

            if (conversations.isEmpty() && messages.isEmpty()) {
                0
            } else {
                val payload = SyncPushRequest(
                    conversations = conversations.map { conversation ->
                        SyncConversation(
                            id = conversation.id,
                            roleCardId = conversation.roleCardId,
                            roleName = chatRepository.roleName(conversation.roleCardId) ?: "未命名角色",
                            title = conversation.title,
                            model = conversation.model,
                            createdAt = conversation.createdAt,
                            updatedAt = conversation.updatedAt,
                            deletedAt = conversation.deletedAt
                        )
                    },
                    messages = messages.map { message ->
                        SyncMessage(
                            id = message.id,
                            conversationId = message.conversationId,
                            role = message.role,
                            content = message.content,
                            createdAt = message.createdAt,
                            updatedAt = message.updatedAt,
                            deletedAt = message.deletedAt
                        )
                    }
                )

                cloud.authorizedPost("/api/sync/push", json.encodeToString(payload))
                chatRepository.markSynced(
                    conversations.map { it.id },
                    messages.map { it.id }
                )
                conversations.size + messages.size
            }
        }
    }
}
