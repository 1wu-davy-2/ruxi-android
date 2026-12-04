package com.ruxi.app.ui.chat

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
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
    private val cloudAuthRepository: CloudAuthRepository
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

    private var conversationId: String? = null
    private var job: Job? = null

    init {
        viewModelScope.launch {
            roleRepository.observe(roleId).collect { role = it }
        }
        viewModelScope.launch {
            val conversation = chatRepository.ensureConversation(roleId, "")
            conversationId = conversation.id
            chatRepository.messages(conversation.id).collect { messages = it }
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

                // 每次 AI 请求先向云端扣 1 次额度；额度不足直接拦截，不调用大模型。
                // idempotencyKey 保证网络重试时不会重复扣。
                val usage = cloudAuthRepository.consumeChat(
                    idempotencyKey = "chat-${UUID.randomUUID()}",
                    conversationId = convId
                ).getOrElse { throw it }
                if (!usage.ok) throw IllegalStateException("额度扣除失败，请稍后重试")

                val localProfile = profileStore.profile.first()
                val userName = localProfile?.nickname?.takeIf { it.isNotBlank() } ?: "对方"
                val quote = if (quoteEnabled) {
                    messages.lastOrNull { it.role == "user" }?.content
                } else {
                    null
                }
                val history = chatRepository.recent(convId, 20)

                chatRepository.append(convId, "user", text)
                input = ""

                val request = ChatRequest(
                    model = profile.model,
                    messages = PromptAssembler.build(currentRole, userName, history, text, quote),
                    stream = true,
                    temperature = 1.0,
                    maxTokens = 400,
                    stop = PromptAssembler.stopSequences,
                    streamOptions = StreamOptions(includeUsage = true)
                )

                val buffer = StringBuilder()
                gateway.stream(profile, request, key).collect { event ->
                    if (event is ChatStreamEvent.Delta) {
                        buffer.append(event.text)
                        streamText = buffer.toString()
                    }
                }

                if (buffer.isNotBlank()) {
                    chatRepository.append(convId, "assistant", buffer.toString())
                }
                streamText = ""
                syncRepository.syncNow()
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
