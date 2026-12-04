package com.ruxi.app.agent

import com.ruxi.core.network.model.ChatMessage

/**
 * 上下文计量：优先用服务端返回的真实 usage；拿不到时按中文 1 字≈1 token、
 * 英文 4 字≈1 token 估算，并在 UI 上标「~」。
 */
object ContextMeter {

    fun estimate(text: String): Int {
        if (text.isEmpty()) return 0
        var cjk = 0
        var other = 0
        for (ch in text) {
            val code = ch.code
            if (code in 0x3400..0x9FFF || code in 0x3000..0x303F || code in 0xF900..0xFAFF) {
                cjk++
            } else {
                other++
            }
        }
        return cjk + (other + 3) / 4 + 1
    }

    fun of(messages: List<ChatMessage>): Int =
        messages.sumOf { estimate(it.content) + 4 }

    fun ratio(used: Int, limit: Int): Float =
        if (limit <= 0) 0f else (used.toFloat() / limit).coerceIn(0f, 1f)

    fun format(tokens: Int): String = "%,d".format(tokens)
}
