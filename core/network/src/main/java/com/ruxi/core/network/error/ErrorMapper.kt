package com.ruxi.core.network.error

object ErrorMapper {

    private const val MAX_DETAIL = 240

    fun fromStatus(code: Int, body: String): LlmException {
        val detail = body.trim().take(MAX_DETAIL)
        return when {
            code == 401 || code == 403 -> LlmException.Unauthorized(code, detail)
            code == 404 -> LlmException.NotFound(detail)
            code == 429 -> LlmException.RateLimited(null)
            code == 413 -> LlmException.ContextOverflow(detail)
            code == 400 || code == 422 ->
                if (looksLikeContextOverflow(detail)) {
                    LlmException.ContextOverflow(detail)
                } else {
                    LlmException.InvalidRequest(code, detail)
                }
            code in 500..599 -> LlmException.Server(code, detail)
            else -> LlmException.InvalidRequest(code, detail)
        }
    }

    /**
     * 中转站的错误文案五花八门，这里只做保守的关键词组合判断，
     * 宁可漏判成 InvalidRequest，也不要把网络错误误报成「上下文超限」。
     */
    private fun looksLikeContextOverflow(detail: String): Boolean {
        val lower = detail.lowercase()
        val mentionsContext = listOf("context", "maximum length", "too long", "token").any(lower::contains)
        val mentionsLimit = listOf("exceed", "overflow", "limit", "maximum", "too long").any(lower::contains)
        return mentionsContext && mentionsLimit
    }
}
