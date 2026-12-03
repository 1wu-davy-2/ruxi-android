package com.ruxi.app.data.cloud

import com.ruxi.core.network.security.SecretStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

sealed interface CloudSession {
    data object Loading : CloudSession
    data object SignedOut : CloudSession
    data class SignedIn(val user: CloudUser) : CloudSession
}

class CloudException(message: String) : Exception(message)

private data class HttpResult(
    val code: Int,
    val body: String,
    val setCookies: List<String>
)

class CloudAuthRepository(
    private val client: OkHttpClient,
    private val json: Json,
    private val secretStore: SecretStore,
    private val configStore: CloudConfigStore
) {

    private val _session = MutableStateFlow<CloudSession>(CloudSession.Loading)
    val session: StateFlow<CloudSession> = _session.asStateFlow()

    private var accessToken: String? = null

    suspend fun bootstrap() {
        val refresh = secretStore.get(KEY_REFRESH)
        if (refresh.isNullOrBlank()) {
            _session.value = CloudSession.SignedOut
            return
        }
        refresh().onFailure {
            clearLocal()
            _session.value = CloudSession.SignedOut
        }
    }

    suspend fun authorizedPost(
        path: String,
        payload: String,
        method: String = "POST"
    ): String = post(path, payload, withAuth = true, method = method).body

    suspend fun uploadKey(baseUrl: String, model: String, apiKey: String): Result<Unit> =
        runCatching {
            val payload = json.encodeToString(
                com.ruxi.app.data.cloud.ApiKeyUpload(
                    baseUrl = baseUrl,
                    model = model,
                    apiKey = apiKey
                )
            )
            authorizedPost("/api/keys", payload, method = "PUT")
            Unit
        }

    suspend fun sendCode(email: String, birthDate: String?, purpose: String): Result<CodeResponse> =
        runCatching {
            val result = post(
                path = "/api/auth/code",
                payload = json.encodeToString(CodeRequest(email.trim(), birthDate, purpose)),
                withAuth = false
            )
            json.decodeFromString<CodeResponse>(result.body)
        }

    suspend fun register(
        username: String,
        phone: String,
        email: String,
        gender: String,
        birthDate: String,
        code: String
    ): Result<CloudUser> = runCatching {
        val result = post(
            path = "/api/auth/register",
            payload = json.encodeToString(
                RegisterRequest(username, phone, email.trim(), gender, birthDate, code.trim())
            ),
            withAuth = false
        )
        val session = json.decodeFromString<SessionResponse>(result.body)
        persist(session, result.setCookies)
        session.user
    }

    suspend fun login(email: String, code: String): Result<CloudUser> = runCatching {
        val result = post(
            path = "/api/auth/login",
            payload = json.encodeToString(LoginRequest(email.trim(), code.trim())),
            withAuth = false
        )
        val session = json.decodeFromString<SessionResponse>(result.body)
        persist(session, result.setCookies)
        session.user
    }

    suspend fun refresh(): Result<CloudUser> = runCatching {
        val cookie = secretStore.get(KEY_REFRESH) ?: throw CloudException("尚未登录")
        val result = post(
            path = "/api/auth/refresh",
            payload = null,
            withAuth = false,
            cookie = "ruxi_refresh=$cookie"
        )
        val session = json.decodeFromString<SessionResponse>(result.body)
        persist(session, result.setCookies)
        session.user
    }

    suspend fun logout(): Result<Unit> = runCatching {
        val cookie = secretStore.get(KEY_REFRESH)
        // 离线也要能退出：服务端撤销失败不影响本地清理
        runCatching {
            post(
                path = "/api/auth/logout",
                payload = null,
                withAuth = true,
                cookie = cookie?.let { "ruxi_refresh=$it" }
            )
        }
        clearLocal()
        _session.value = CloudSession.SignedOut
    }

    private suspend fun persist(session: SessionResponse, setCookies: List<String>) {
        accessToken = session.accessToken
        secretStore.put(KEY_USER, json.encodeToString(session.user))
        cookieValue(setCookies)?.let { secretStore.put(KEY_REFRESH, it) }
        _session.value = CloudSession.SignedIn(session.user)
    }

    private fun cookieValue(setCookies: List<String>): String? {
        val raw = setCookies.firstOrNull { it.startsWith("ruxi_refresh=") } ?: return null
        return raw.removePrefix("ruxi_refresh=").substringBefore(";").takeIf { it.isNotBlank() }
    }

    private suspend fun clearLocal() {
        accessToken = null
        secretStore.remove(KEY_USER)
        secretStore.remove(KEY_REFRESH)
    }

    private suspend fun post(
        path: String,
        payload: String?,
        withAuth: Boolean,
        cookie: String? = null,
        method: String = "POST"
    ): HttpResult = withContext(Dispatchers.IO) {
        val base = configStore.baseUrl.first()
        val url = (base + path).toHttpUrlOrNull() ?: throw CloudException("云端地址无效：$base")

        val builder = Request.Builder()
            .url(url)
            .header("Accept", "application/json")
            .method(method, payload?.toRequestBody(JSON) ?: "".toRequestBody(JSON))

        if (withAuth) {
            accessToken?.let { builder.header("Authorization", "Bearer $it") }
        }
        cookie?.let { builder.header("Cookie", it) }

        val result = try {
            client.newCall(builder.build()).execute().use { response ->
                HttpResult(
                    code = response.code,
                    body = response.body?.string().orEmpty(),
                    setCookies = response.headers.values("Set-Cookie")
                )
            }
        } catch (e: Exception) {
            throw CloudException("连不上云端服务：${e.message ?: "网络异常"}")
        }

        if (result.code !in 200..299) {
            throw CloudException(parseError(result.body))
        }
        result
    }

    private fun parseError(body: String): String {
        val parsed = runCatching { json.decodeFromString<ErrorBody>(body) }.getOrNull()
        return parsed?.error?.message?.takeIf { it.isNotBlank() } ?: "云端请求失败"
    }

    private companion object {
        val JSON = "application/json; charset=utf-8".toMediaType()
        const val KEY_USER = "cloud_user"
        const val KEY_REFRESH = "cloud_refresh"
    }
}
