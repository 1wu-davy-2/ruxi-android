package com.ruxi.app.agent

import com.ruxi.app.data.cloud.CloudAuthRepository
import com.ruxi.core.database.RuxiDatabase
import com.ruxi.core.database.entity.AgentRunEntity
import com.ruxi.core.database.entity.KnowledgeChunkEntity
import com.ruxi.core.network.ChatStreamEvent
import com.ruxi.core.network.LlmGateway
import com.ruxi.core.network.endpoint.EndpointRepository
import com.ruxi.core.network.model.ChatMessage
import com.ruxi.core.network.model.ChatRequest
import com.ruxi.core.network.model.StreamOptions
import com.ruxi.core.network.security.SecretStore
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.flow.first
import java.util.UUID

data class AgentResult(
    val text: String,
    val inputTokens: Int,
    val outputTokens: Int
)

/**
 * 本地弱 Agent：只做「检索 → 独立会话调用 → 计量 → 压缩」。
 * 不做工具循环、不做多步规划，每轮任务都不继承聊天上下文。
 */
class AgentRepository(
    private val db: RuxiDatabase,
    private val gateway: LlmGateway,
    private val endpointRepository: EndpointRepository,
    private val secretStore: SecretStore,
    private val cloudAuth: CloudAuthRepository
) {

    suspend fun retrieve(
        roleId: String,
        query: String,
        topK: Int = 3,
        budgetTokens: Int = 2_000
    ): List<KnowledgeChunkEntity> {
        val all = db.knowledgeChunkDao().forRole(roleId)
        if (all.isEmpty()) return emptyList()
        val ranked = all.map { it to score(query, it) }
            .filter { it.second > 0 }
            .sortedByDescending { it.second }
        val picked = mutableListOf<KnowledgeChunkEntity>()
        var budget = budgetTokens
        for ((chunk, _) in ranked) {
            if (picked.size >= topK || budget <= 0) break
            if (chunk.tokenEstimate > budget) continue
            picked += chunk
            budget -= chunk.tokenEstimate
        }
        return picked
    }

    private fun score(query: String, chunk: KnowledgeChunkEntity): Int {
        val q = query.filter { it.isLetterOrDigit() || it.isWhitespace() }.trim()
        if (q.isEmpty()) return 0
        val normalized = q.replace("\\s+".toRegex(), "")
        val grams = (0 until (normalized.length - 1))
            .map { normalized.substring(it, it + 2) }
            .distinct()
            .take(24)
        val haystack = "${chunk.title} ${chunk.keywords} ${chunk.content}"
        return grams.count { haystack.contains(it) }
    }

    /** 每轮独立会话：只带 system + 本次 prompt，不带任何聊天历史。 */
    suspend fun runTask(
        system: String,
        prompt: String,
        purpose: String,
        maxTokens: Int,
        contextUsed: Int,
        contextLimit: Int
    ): Result<AgentResult> = runCatching {
        val profile = endpointRepository.activeProfile().first()
            ?: throw IllegalStateException("先去设置页配置中转站与模型")
        if (profile.baseUrl.isBlank() || profile.model.isBlank()) {
            throw IllegalStateException("先去设置页配置中转站与模型")
        }
        val key = secretStore.get(profile.id)
            ?: throw IllegalStateException("先去设置页填写 API Key")

        cloudAuth.consumeChat("agent-${UUID.randomUUID()}", null, purpose).getOrThrow()

        val request = ChatRequest(
            model = profile.model,
            messages = listOf(ChatMessage.system(system), ChatMessage.user(prompt)),
            stream = true,
            temperature = 0.2,
            maxTokens = maxTokens,
            streamOptions = StreamOptions(includeUsage = true)
        )
        val buffer = StringBuilder()
        var inputTokens = 0
        var outputTokens = 0
        gateway.stream(profile, request, key).collect { event ->
            when (event) {
                is ChatStreamEvent.Delta -> buffer.append(event.text)
                is ChatStreamEvent.Usage -> {
                    inputTokens = event.promptTokens
                    outputTokens = event.completionTokens
                }
                else -> Unit
            }
        }
        record(purpose, profile.model, inputTokens, outputTokens, contextUsed, contextLimit, "")
        AgentResult(buffer.toString().trim(), inputTokens, outputTokens)
    }

    suspend fun record(
        purpose: String,
        model: String,
        inputTokens: Int,
        outputTokens: Int,
        contextUsed: Int,
        contextLimit: Int,
        note: String
    ) {
        db.agentRunDao().insert(
            AgentRunEntity(
                id = UUID.randomUUID().toString(),
                purpose = purpose,
                model = model,
                inputTokens = inputTokens,
                outputTokens = outputTokens,
                contextUsed = contextUsed,
                contextLimit = contextLimit,
                note = note,
                createdAt = System.currentTimeMillis()
            )
        )
    }

    suspend fun totalTokens(): Int = db.agentRunDao().totalTokens()
}
