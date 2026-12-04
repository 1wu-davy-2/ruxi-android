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

class CloudException(message: String, val code: String = "") : Exception(message)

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

    suspend fun sendCode(
        email: String,
        birthDate: String?,
        purpose: String,
        adultConfirmed: Boolean = false
    ): Result<CodeResponse> = runCatching {
        val result = post(
            path = "/api/auth/code",
            payload = json.encodeToString(
                CodeRequest(email.trim(), birthDate, purpose, adultConfirmed)
            ),
            withAuth = false
        )
        json.decodeFromString<CodeResponse>(result.body)
    }

    suspend fun register(
        username: String,
        phone: String,
        email: String,
        password: String,
        code: String,
        adultConfirmed: Boolean = true,
        gender: String = "OTHER",
        birthDate: String? = null
    ): Result<CloudUser> = runCatching {
        val result = post(
            path = "/api/auth/register",
            payload = json.encodeToString(
                RegisterRequest(
                    username = username.trim(),
                    phone = phone.trim(),
                    email = email.trim(),
                    password = password,
                    code = code.trim(),
                    gender = gender,
                    birthDate = birthDate,
                    adultConfirmed = adultConfirmed
                )
            ),
            withAuth = false
        )
        val session = json.decodeFromString<SessionResponse>(result.body)
        persist(session, result.setCookies)
        session.user
    }

    /** 密码登录：邮箱或手机号均可。 */
    suspend fun loginPassword(identifier: String, password: String): Result<CloudUser> =
        login(LoginRequest(identifier = identifier.trim(), password = password))

    /** 验证码登录：备用通道，旧账号首次设密码也走这里。 */
    suspend fun loginCode(identifier: String, code: String): Result<CloudUser> =
        login(LoginRequest(identifier = identifier.trim(), code = code.trim()))

    private suspend fun login(request: LoginRequest): Result<CloudUser> = runCatching {
        val result = post(
            path = "/api/auth/login",
            payload = json.encodeToString(request),
            withAuth = false
        )
        val session = json.decodeFromString<SessionResponse>(result.body)
        persist(session, result.setCookies)
        session.user
    }

    suspend fun resetPassword(email: String, code: String, password: String): Result<CloudUser> =
        runCatching {
            val result = post(
                path = "/api/auth/reset-password",
                payload = json.encodeToString(
                    ResetPasswordRequest(email.trim(), code.trim(), password)
                ),
                withAuth = false
            )
            val session = json.decodeFromString<SessionResponse>(result.body)
            persist(session, result.setCookies)
            session.user
        }

    /** 旧账号首次设置密码；需要已登录的访问令牌。 */
    suspend fun setPassword(password: String): Result<CloudUser> = runCatching {
        val result = post(
            path = "/api/auth/set-password",
            payload = json.encodeToString(SetPasswordRequest(password)),
            withAuth = true
        )
        val session = json.decodeFromString<SessionResponse>(result.body)
        persist(session, result.setCookies)
        session.user
    }

    /** 每次 AI 聊天前扣次数；同一 idempotencyKey 重试不会重复扣。 */
    suspend fun consumeChat(
        idempotencyKey: String,
        conversationId: String?,
        kind: String = "CHAT"
    ): Result<UsageResponse> = runCatching {
        val result = post(
            path = "/api/usage/consume",
            payload = json.encodeToString(
                UsageConsumeRequest(idempotencyKey, conversationId, kind)
            ),
            withAuth = true
        )
        val usage = json.decodeFromString<UsageResponse>(result.body)
        val current = _session.value
        if (current is CloudSession.SignedIn) {
            _session.value = CloudSession.SignedIn(
                current.user.copy(
                    plan = usage.plan,
                    quotaTotal = usage.quotaTotal,
                    quotaUsed = usage.quotaUsed,
                    quotaRemaining = usage.quotaRemaining
                )
            )
        }
        usage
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
        var retried = false
        while (true) {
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

            // access token 15 分钟过期：自动 refresh 后重放一次，用户无感。
            if (result.code == 401 && withAuth && cookie == null && !retried && accessToken != null) {
                if (refresh().isSuccess) {
                    retried = true
                    continue
                }
            }

            if (result.code !in 200..299) {
                val detail = parseError(result.body)
                throw CloudException(
                    detail.message.takeIf { it.isNotBlank() } ?: "云端请求失败",
                    detail.code
                )
            }
            return@withContext result
        }
        throw CloudException("云端请求失败")
    }

    private fun parseError(body: String): ErrorDetail =
        runCatching { json.decodeFromString<ErrorBody>(body) }.getOrNull()?.error
            ?: ErrorDetail()

    private companion object {
        val JSON = "application/json; charset=utf-8".toMediaType()
        const val KEY_USER = "cloud_user"
        const val KEY_REFRESH = "cloud_refresh"
    }
}
