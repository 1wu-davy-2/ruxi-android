package com.ruxi.core.network.error

sealed class LlmException(message: String, cause: Throwable? = null) : Exception(message, cause) {

    class MissingApiKey : LlmException("尚未配置 API Key")

    class InvalidUrl(val url: String) : LlmException("Base URL 无效：$url")

    class Unauthorized(val status: Int, val detail: String) :
        LlmException("鉴权失败（HTTP $status），请检查 API Key 与权限")

    class NotFound(val detail: String) :
        LlmException("接口不存在（404），请检查 Base URL 是否缺少 /v1")

    class InvalidRequest(val status: Int, val detail: String) :
        LlmException("请求被拒绝（HTTP $status）")

    class RateLimited(val retryAfterSeconds: Long?) :
        LlmException("请求过于频繁或额度不足，请稍后重试")

    class ContextOverflow(val detail: String) :
        LlmException("上下文超出模型上限，需要压缩后再发送")

    class Server(val status: Int, val detail: String) :
        LlmException("服务端错误（HTTP $status）")

    class Network(cause: Throwable) :
        LlmException("网络不可用：${cause.message ?: cause.javaClass.simpleName}", cause)

    class Protocol(val detail: String) :
        LlmException("响应格式异常：$detail")
}
