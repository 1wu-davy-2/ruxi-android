package com.ruxi.core.network.model

import kotlinx.serialization.Serializable

/**
 * 一个可运行期切换的接入点。API Key 不在这里，只存 Keystore 别名（id）。
 */
@Serializable
data class EndpointProfile(
    val id: String = "default",
    val name: String = "默认中转站",
    val provider: ProviderType = ProviderType.OPENAI_COMPATIBLE,
    val baseUrl: String = "",
    val model: String = "",
    val temperature: Double? = null,
    val maxOutputTokens: Int? = null,
    val maxContextTokens: Int = 32_768,
    val extraHeaders: Map<String, String> = emptyMap()
)
