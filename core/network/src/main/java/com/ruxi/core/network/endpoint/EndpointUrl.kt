package com.ruxi.core.network.endpoint

import com.ruxi.core.network.model.EndpointProfile
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

object EndpointUrl {

    private const val CHAT_PATH = "chat/completions"

    fun isValid(raw: String): Boolean {
        val url = raw.trim().toHttpUrlOrNull() ?: return false
        return url.scheme == "http" || url.scheme == "https"
    }

    /**
     * 用户可能填 https://host、https://host/v1 或完整 .../v1/chat/completions。
     * 统一归一化后再拼，避免出现 /v1/v1/chat/completions。
     */
    fun normalizeBase(raw: String): String {
        var base = raw.trim().trimEnd('/')
        listOf("/$CHAT_PATH", "/v1/$CHAT_PATH").forEach { suffix ->
            if (base.endsWith(suffix, ignoreCase = true)) {
                base = base.dropLast(suffix.length)
            }
        }
        return base.trimEnd('/')
    }

    fun chatCandidates(profile: EndpointProfile): List<String> {
        val base = normalizeBase(profile.baseUrl)
        if (base.isBlank()) return emptyList()
        val roots = LinkedHashSet<String>()
        roots.add(base)
        if (!base.endsWith("/v1", ignoreCase = true)) {
            roots.add("$base/v1")
        }
        return roots.map { "$it/$CHAT_PATH" }
    }
}
