package com.ruxi.core.network.model

import kotlinx.serialization.Serializable

@Serializable
enum class ProviderType {
    OPENAI_COMPATIBLE,
    DEEPSEEK,
    CUSTOM
}
