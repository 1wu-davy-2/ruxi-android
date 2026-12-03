package com.ruxi.core.network.model

import kotlinx.serialization.Serializable

@Serializable
data class ChatMessage(
    val role: String,
    val content: String
) {
    companion object {
        fun system(text: String) = ChatMessage("system", text)
        fun user(text: String) = ChatMessage("user", text)
        fun assistant(text: String) = ChatMessage("assistant", text)
    }
}

@Serializable
data class StreamOptions(
    @kotlinx.serialization.SerialName("include_usage")
    val includeUsage: Boolean = true
)

@Serializable
data class ChatRequest(
    val model: String,
    val messages: List<ChatMessage>,
    val stream: Boolean,
    val temperature: Double? = null,
    @kotlinx.serialization.SerialName("max_tokens")
    val maxTokens: Int? = null,
    val stop: List<String>? = null,
    @kotlinx.serialization.SerialName("stream_options")
    val streamOptions: StreamOptions? = null
)
