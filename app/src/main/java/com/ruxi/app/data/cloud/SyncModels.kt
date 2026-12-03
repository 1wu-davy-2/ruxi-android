package com.ruxi.app.data.cloud

import kotlinx.serialization.Serializable

@Serializable
data class SyncConversation(
    val id: String,
    val roleCardId: String = "",
    val roleName: String = "",
    val title: String = "",
    val model: String = "",
    val createdAt: Long,
    val updatedAt: Long,
    val deletedAt: Long? = null
)

@Serializable
data class SyncMessage(
    val id: String,
    val conversationId: String,
    val role: String,
    val content: String,
    val createdAt: Long,
    val updatedAt: Long,
    val deletedAt: Long? = null
)

@Serializable
data class SyncPushRequest(
    val conversations: List<SyncConversation>,
    val messages: List<SyncMessage>
)
