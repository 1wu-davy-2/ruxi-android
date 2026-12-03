package com.ruxi.core.network

import com.ruxi.core.network.model.ChatRequest
import com.ruxi.core.network.model.EndpointProfile
import kotlinx.coroutines.flow.Flow

sealed interface ChatStreamEvent {
    data class Delta(val text: String) : ChatStreamEvent
    data class Reasoning(val text: String) : ChatStreamEvent
    data class Usage(val promptTokens: Int, val completionTokens: Int) : ChatStreamEvent
    data object Done : ChatStreamEvent
}

data class ProbeResult(
    val ok: Boolean,
    val endpoint: String?,
    val message: String
)

interface LlmGateway {

    fun stream(
        profile: EndpointProfile,
        request: ChatRequest,
        apiKey: String? = null
    ): Flow<ChatStreamEvent>

    suspend fun probe(
        profile: EndpointProfile,
        apiKey: String? = null
    ): ProbeResult
}
