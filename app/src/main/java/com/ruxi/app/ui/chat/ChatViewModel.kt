package com.ruxi.app.ui.chat

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.ruxi.app.agent.AgentRepository
import com.ruxi.app.agent.AgentSettingsStore
import com.ruxi.app.agent.ContextManager
import com.ruxi.app.agent.ContextMeter
import com.ruxi.app.data.ChatRepository
import com.ruxi.app.data.ProfileStore
import com.ruxi.app.data.RoleRepository
import com.ruxi.app.data.cloud.CloudAuthRepository
import com.ruxi.app.data.cloud.SyncRepository
import com.ruxi.app.domain.PromptAssembler
import com.ruxi.app.domain.SafetyGuard
import com.ruxi.core.database.entity.MessageEntity
import com.ruxi.core.database.entity.RoleCardEntity
import com.ruxi.core.network.ChatStreamEvent
import com.ruxi.core.network.LlmGateway
import com.ruxi.core.network.endpoint.EndpointRepository
import com.ruxi.core.network.error.LlmException
import com.ruxi.core.network.model.ChatRequest
import com.ruxi.core.network.model.StreamOptions
import com.ruxi.core.network.security.SecretStore
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import java.util.UUID

class ChatViewModel(
    private val roleId: String,
    private val roleRepository: RoleRepository,
    private val chatRepository: ChatRepository,
    private val endpointRepository: EndpointRepository,
    private val secretStore: SecretStore,
    private val gateway: LlmGateway,
    private val profileStore: ProfileStore,
    private val syncRepository: SyncRepository,
    private val cloudAuthRepository: CloudAuthRepository,
    private val agentRepository: AgentRepository,
    private val contextManager: ContextManager,
    private val agentSettingsStore: AgentSettingsStore
) : ViewModel() {

    var role by mutableStateOf<RoleCardEntity?>(null)
        private set
    var messages by mutableStateOf<List<MessageEntity>>(emptyList())
        private set
    var input by mutableStateOf("")
    var streaming by mutableStateOf(false)
        private set
    var streamText by mutableStateOf("")
        private set
    var error by mutableStateOf<String?>(null)
        private set
    var safetyTriggered by mutableStateOf(false)
        private set
    var quoteEnabled by mutableStateOf(true)

    var contextUsed by mutableIntStateOf(0)
        private set
    var contextLimit by mutableIntStateOf(1_000_000)
        private set
    var lastInputTokens by mutableIntStateOf(0)
        private set
    var estimateOnly by mutableStateOf(true)
        private set
    var compactRatio by mutableStateOf(0.50f)
        private set
    var autoCompact by mutableStateOf(true)
        private set
    var compactDialog by mutableStateOf(false)
        private set
    var compacting by mutableStateOf(false)
        private set
    var notice by mutableStateOf<String?>(null)
        private set

    private var conversationId: String? = null
    private var job: Job? = null

    init {
        viewModelScope.launch {
            roleRepository.observe(roleId).collect { role = it }
        }
        viewModelScope.launch {
            val conversation = chatRepository.ensureConversation(roleId, "")
            conversationId = conversation.id
            contextUsed = conversation.contextUsed
            contextLimit = conversation.contextLimit
            chatRepository.messages(conversation.id).collect { messages = it }
        }
        viewModelScope.launch {
            agentSettingsStore.config.collect { config ->
                contextLimit = config.contextLimit
                compactRatio = config.compactRatio
                autoCompact = config.autoCompact
            }
        }
    }

    fun send() {
        val text = input.trim()
        val currentRole = role ?: return
        if (text.isEmpty() || streaming) return

        if (SafetyGuard.triggered(text, currentRole.safeword)) {
            safetyTriggered = true
            input = ""
            return
        }

        val convId = conversationId ?: return
        job = viewModelScope.launch {
            streaming = true
            error = null
            notice = null
            streamText = ""
            try {
                val profile = endpointRepository.activeProfile().first()
                if (profile == null || profile.baseUrl.isBlank() || profile.model.isBlank()) {
                    error = "先去设置页配置中转站与模型"
                    return@launch
                }
                val key = secretStore.get(profile.id)
                if (key.isNullOrBlank()) {
                    error = "先去设置页填写 API Key"
                    return@launch
                }

                val usage = cloudAuthRepository.consumeChat(
                    idempotencyKey = "chat-${UUID.randomUUID()}",
                    conversationId = convId
                ).getOrElse { throw it }
                if (!usage.ok) throw IllegalStateException("额度扣除失败，请稍后重试")

                val chunks = agentRepository.retrieve(currentRole.id, text).map { it.content }
                val summary = contextManager.promptPrefix(convId)
                val localProfile = profileStore.profile.first()
                val userName = localProfile?.nickname?.takeIf { it.isNotBlank() } ?: "对方"
                val quote = if (quoteEnabled) {
                    messages.lastOrNull { it.role == "user" }?.content
                } else {
                    null
                }
                val history = chatRepository.recent(convId, 20)

                val request = ChatRequest(
                    model = profile.model,
                    messages = PromptAssembler.build(
                        currentRole, userName, history, text, quote, chunks, summary
                    ),
                    stream = true,
                    temperature = 1.0,
                    maxTokens = 400,
                    stop = PromptAssembler.stopSequences,
                    streamOptions = StreamOptions(includeUsage = true)
                )

                contextUsed = ContextMeter.of(request.messages)
                estimateOnly = true
                chatRepository.updateContextUsage(convId, contextUsed, contextLimit)

                chatRepository.append(convId, "user", text)
                input = ""

                val buffer = StringBuilder()
                gateway.stream(profile, request, key).collect { event ->
                    when (event) {
                        is ChatStreamEvent.Delta -> {
                            buffer.append(event.text)
                            streamText = buffer.toString()
                        }
                        is ChatStreamEvent.Usage -> {
                            lastInputTokens = event.promptTokens
                            if (event.promptTokens > 0) {
                                contextUsed = event.promptTokens
                                estimateOnly = false
                                chatRepository.updateContextUsage(convId, contextUsed, contextLimit)
                                agentRepository.record(
                                    "CHAT", profile.model, event.promptTokens,
                                    event.completionTokens, contextUsed, contextLimit, ""
                                )
                            }
                        }
                        else -> Unit
                    }
                }

                if (buffer.isNotBlank()) {
                    chatRepository.append(convId, "assistant", buffer.toString())
                }
                streamText = ""
                syncRepository.syncNow()
                checkCompaction(convId)
            } catch (e: CancellationException) {
                throw e
            } catch (e: LlmException) {
                if (streamText.isNotBlank()) {
                    chatRepository.append(convId, "assistant", streamText)
                    streamText = ""
                }
                error = e.message ?: "请求失败"
            } catch (e: Exception) {
                if (streamText.isNotBlank()) {
                    chatRepository.append(convId, "assistant", streamText)
                    streamText = ""
                }
                error = e.message ?: "请求失败"
            } finally {
                streaming = false
            }
        }
    }

    private fun checkCompaction(convId: String) {
        val ratio = ContextMeter.ratio(contextUsed, contextLimit)
        if (ratio < compactRatio) return
        if (autoCompact) compactNow() else compactDialog = true
    }

    fun dismissCompact() {
        compactDialog = false
    }

    fun compactNow() {
        val convId = conversationId ?: return
        if (compacting) return
        compactDialog = false
        viewModelScope.launch {
            compacting = true
            contextManager.compact(convId, contextUsed, contextLimit)
                .onSuccess {
                    val updated = chatRepository.conversation(convId)
                    contextUsed = updated?.contextUsed ?: 0
                    estimateOnly = true
                    notice = "上下文已压缩，旧消息仍保留在本机"
                }
                .onFailure { error = it.message ?: "压缩失败，原上下文未改动" }
            compacting = false
        }
    }

    fun clearNotice() {
        notice = null
    }

    fun stop() {
        val convId = conversationId ?: return
        val partial = streamText
        job?.cancel()
        job = null
        streaming = false
        streamText = ""
        if (partial.isNotBlank()) {
            viewModelScope.launch {
                chatRepository.append(convId, "assistant", partial)
            }
        }
    }

    fun clear() {
        val convId = conversationId ?: return
        viewModelScope.launch { chatRepository.clear(convId) }
    }

    fun dismissSafety() {
        safetyTriggered = false
    }
}
