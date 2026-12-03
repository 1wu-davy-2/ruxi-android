package com.ruxi.core.network.openai

import com.ruxi.core.network.ChatStreamEvent
import com.ruxi.core.network.LlmGateway
import com.ruxi.core.network.ProbeResult
import com.ruxi.core.network.endpoint.EndpointUrl
import com.ruxi.core.network.error.ErrorMapper
import com.ruxi.core.network.error.LlmException
import com.ruxi.core.network.model.ChatMessage
import com.ruxi.core.network.model.ChatRequest
import com.ruxi.core.network.model.EndpointProfile
import com.ruxi.core.network.security.SecretStore
import com.ruxi.core.network.sse.SseEvent
import com.ruxi.core.network.sse.SseParser
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.FlowCollector
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.withContext
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import java.io.IOException

class OpenAiCompatibleClient(
    private val client: OkHttpClient,
    private val json: Json,
    private val secretStore: SecretStore
) : LlmGateway {

    override fun stream(
        profile: EndpointProfile,
        request: ChatRequest,
        apiKey: String?
    ): Flow<ChatStreamEvent> = flow {
        val key = apiKey ?: secretStore.get(profile.id)
        if (key.isNullOrBlank()) throw LlmException.MissingApiKey()

        val urls = EndpointUrl.chatCandidates(profile)
        if (urls.isEmpty()) throw LlmException.InvalidUrl(profile.baseUrl)

        var lastError: LlmException? = null
        for (url in urls) {
            try {
                emitAll(streamOnce(url, key, profile, request))
                return@flow
            } catch (e: LlmException.NotFound) {
                // 只有「端点不存在」才换下一个候选；已经开始输出后不再重试，避免重复内容。
                lastError = e
            }
        }
        throw lastError ?: LlmException.Protocol("没有可用端点")
    }.flowOn(Dispatchers.IO)

    override suspend fun probe(
        profile: EndpointProfile,
        apiKey: String?
    ): ProbeResult = withContext(Dispatchers.IO) {
        val key = apiKey ?: secretStore.get(profile.id)
        if (key.isNullOrBlank()) return@withContext ProbeResult(false, null, "尚未配置 API Key")
        if (profile.model.isBlank()) return@withContext ProbeResult(false, null, "尚未填写模型名")

        val urls = EndpointUrl.chatCandidates(profile)
        if (urls.isEmpty()) return@withContext ProbeResult(false, null, "Base URL 无效")

        var lastMessage = "无法连接"
        var success: ProbeResult? = null

        for (url in urls) {
            try {
                val request = ChatRequest(
                    model = profile.model,
                    messages = listOf(ChatMessage.user("ping")),
                    stream = false,
                    maxTokens = 1
                )
                execute(url, key, profile, request).use { response ->
                    if (response.isSuccessful) {
                        success = ProbeResult(true, url, "连接成功")
                    } else {
                        lastMessage = ErrorMapper
                            .fromStatus(response.code, response.body?.string().orEmpty())
                            .message ?: "连接失败"
                    }
                }
            } catch (e: LlmException) {
                lastMessage = e.message ?: "连接失败"
            } catch (e: Exception) {
                lastMessage = e.message ?: "连接失败"
            }
            if (success != null) break
        }

        success ?: ProbeResult(false, null, lastMessage)
    }

    private fun streamOnce(
        url: String,
        key: String,
        profile: EndpointProfile,
        request: ChatRequest
    ): Flow<ChatStreamEvent> = flow {
        execute(url, key, profile, request).use { response ->
            if (!response.isSuccessful) {
                throw ErrorMapper.fromStatus(response.code, response.body?.string().orEmpty())
            }
            val body = response.body ?: throw LlmException.Protocol("响应为空")
            val parser = SseParser()

            body.source().use { source ->
                while (true) {
                    currentCoroutineContext().ensureActive()
                    val line = source.readUtf8Line() ?: break
                    for (event in parser.feed(line + "\n")) {
                        emitSse(event)
                    }
                }
            }
            for (event in parser.finish()) {
                emitSse(event)
            }
        }
    }

    private suspend fun FlowCollector<ChatStreamEvent>.emitSse(event: SseEvent) {
        val data = event.data.trim()
        if (data.isEmpty()) return
        if (data == "[DONE]") {
            emit(ChatStreamEvent.Done)
            return
        }

        val chunk = runCatching { json.decodeFromString<OpenAiChunk>(data) }.getOrNull() ?: return
        val delta = chunk.choices.firstOrNull()?.delta

        delta?.reasoningContent?.takeIf { it.isNotEmpty() }?.let {
            emit(ChatStreamEvent.Reasoning(it))
        }
        delta?.content?.takeIf { it.isNotEmpty() }?.let {
            emit(ChatStreamEvent.Delta(it))
        }
        chunk.usage?.let { usage ->
            val prompt = usage.promptTokens ?: 0
            val completion = usage.completionTokens ?: 0
            if (prompt > 0 || completion > 0) {
                emit(ChatStreamEvent.Usage(prompt, completion))
            }
        }
    }

    private fun execute(
        url: String,
        key: String,
        profile: EndpointProfile,
        request: ChatRequest
    ): Response {
        val httpUrl = url.toHttpUrlOrNull() ?: throw LlmException.InvalidUrl(url)
        val payload = json.encodeToString(request).toRequestBody(JSON_MEDIA_TYPE)

        val builder = Request.Builder()
            .url(httpUrl)
            .post(payload)
            .header("Authorization", "Bearer $key")
            .header("Accept", if (request.stream) "text/event-stream" else "application/json")
            .header("User-Agent", USER_AGENT)

        profile.extraHeaders.forEach { (name, value) -> builder.header(name, value) }

        return try {
            client.newCall(builder.build()).execute()
        } catch (e: IOException) {
            throw LlmException.Network(e)
        }
    }

    private companion object {
        const val USER_AGENT = "ruxi-android/0.1"
        val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()
    }
}
