package com.ruxi.app.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.ruxi.app.RuxiApp
import com.ruxi.core.network.ChatStreamEvent
import com.ruxi.core.network.LlmGateway
import com.ruxi.core.network.endpoint.EndpointRepository
import com.ruxi.core.network.endpoint.EndpointUrl
import com.ruxi.core.network.error.LlmException
import com.ruxi.core.network.model.ChatMessage
import com.ruxi.core.network.model.ChatRequest
import com.ruxi.core.network.model.EndpointProfile
import com.ruxi.core.network.model.StreamOptions
import com.ruxi.core.network.security.SecretStore
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

class NetworkCheckViewModel(
    private val repository: EndpointRepository,
    private val secretStore: SecretStore,
    private val gateway: LlmGateway
) : ViewModel() {

    var baseUrl by mutableStateOf("")
    var model by mutableStateOf("")
    var apiKey by mutableStateOf("")
    var output by mutableStateOf("")
    var status by mutableStateOf("尚未配置")
    var isBusy by mutableStateOf(false)
    var hasStoredKey by mutableStateOf(false)
        private set

    private var job: Job? = null

    init {
        viewModelScope.launch {
            repository.activeProfile().first()?.let { profile ->
                baseUrl = profile.baseUrl
                model = profile.model
            }
            hasStoredKey = secretStore.get(PROFILE_ID) != null
            if (hasStoredKey) status = "已保存密钥，可直接测试"
        }
    }

    fun saveAndTest() {
        if (isBusy) return

        val rawBase = baseUrl.trim()
        if (!EndpointUrl.isValid(rawBase)) {
            status = "Base URL 无效，需要以 http:// 或 https:// 开头"
            return
        }
        if (model.isBlank()) {
            status = "请填写模型名"
            return
        }

        val profile = EndpointProfile(
            id = PROFILE_ID,
            baseUrl = rawBase.trimEnd('/'),
            model = model.trim(),
            temperature = 1.0,
            maxOutputTokens = 512
        )

        job = viewModelScope.launch {
            isBusy = true
            output = ""
            status = "正在连接…"
            try {
                if (apiKey.isNotBlank()) {
                    secretStore.put(profile.id, apiKey.trim())
                    apiKey = ""
                    hasStoredKey = true
                }
                val key = secretStore.get(profile.id)
                if (key.isNullOrBlank()) {
                    status = "请先填写 API Key"
                    return@launch
                }

                repository.save(profile)

                val probe = gateway.probe(profile, key)
                if (!probe.ok) {
                    status = probe.message
                    return@launch
                }
                status = "已连接 · ${probe.endpoint.orEmpty()}"

                gateway.stream(
                    profile = profile,
                    request = ChatRequest(
                        model = profile.model,
                        messages = listOf(
                            ChatMessage.system("你是一个连通性自检助手，回答不超过 30 个字。"),
                            ChatMessage.user("用一句话向我打个招呼。")
                        ),
                        stream = true,
                        temperature = 1.0,
                        maxTokens = 120,
                        streamOptions = StreamOptions(includeUsage = true)
                    ),
                    apiKey = key
                ).collect { event ->
                    when (event) {
                        is ChatStreamEvent.Delta -> output += event.text
                        is ChatStreamEvent.Reasoning -> Unit
                        is ChatStreamEvent.Usage ->
                            status = "已连接 · 输入 ${event.promptTokens} / 输出 ${event.completionTokens} tokens"
                        ChatStreamEvent.Done -> Unit
                    }
                }

                status = if (output.isBlank()) {
                    "连接成功，但没有收到文本内容（可能是模型名不匹配）"
                } else {
                    "完成 · ${probe.endpoint.orEmpty()}"
                }
            } catch (e: CancellationException) {
                status = "已停止"
                throw e
            } catch (e: LlmException) {
                status = e.message ?: "请求失败"
            } catch (e: Exception) {
                status = e.message ?: "请求失败"
            } finally {
                isBusy = false
            }
        }
    }

    fun stop() {
        job?.cancel()
        job = null
        isBusy = false
    }

    fun forgetKey() {
        viewModelScope.launch {
            secretStore.remove(PROFILE_ID)
            hasStoredKey = false
            status = "已清除本机密钥"
        }
    }

    companion object {
        const val PROFILE_ID = "default"

        fun factory(app: RuxiApp): ViewModelProvider.Factory = object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T {
                return NetworkCheckViewModel(
                    repository = app.container.endpointRepository,
                    secretStore = app.container.secretStore,
                    gateway = app.container.gateway
                ) as T
            }
        }
    }
}
