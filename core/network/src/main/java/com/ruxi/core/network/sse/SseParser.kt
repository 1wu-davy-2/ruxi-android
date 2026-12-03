package com.ruxi.core.network.sse

/** 一个 SSE 事件。[event] 对应 `event:` 字段，[data] 对应多行 `data:` 拼接结果。 */
data class SseEvent(
    val event: String?,
    val data: String
)

/**
 * 增量式 SSE 解析器：喂入任意切分的文本块，吐出完整事件。
 * 纯 Kotlin，无 Android 依赖，可在 JVM 单测中直接验证。
 */
class SseParser {

    private val lineBuffer = StringBuilder()
    private val dataLines = mutableListOf<String>()
    private var currentEvent: String? = null
    private var pendingCr = false

    fun feed(chunk: String): List<SseEvent> {
        if (chunk.isEmpty()) return emptyList()
        val out = ArrayList<SseEvent>(2)
        var index = 0

        if (pendingCr) {
            pendingCr = false
            if (chunk[0] == '\n') index = 1
        }

        while (index < chunk.length) {
            when (val ch = chunk[index]) {
                '\n' -> {
                    flushLine(out)
                    index++
                }
                '\r' -> {
                    flushLine(out)
                    if (index == chunk.length - 1) {
                        // 行已结束，但 \n 可能落在下一个数据块里
                        pendingCr = true
                        index++
                    } else {
                        index += if (chunk[index + 1] == '\n') 2 else 1
                    }
                }
                else -> {
                    lineBuffer.append(ch)
                    index++
                }
            }
        }
        return out
    }

    fun finish(): List<SseEvent> {
        val out = ArrayList<SseEvent>(1)
        if (lineBuffer.isNotEmpty()) flushLine(out)
        dispatch(out)
        return out
    }

    private fun flushLine(out: MutableList<SseEvent>) {
        val line = lineBuffer.toString()
        lineBuffer.setLength(0)

        if (line.isEmpty()) {
            dispatch(out)
            return
        }
        if (line.startsWith(":")) return // 注释/心跳

        val colon = line.indexOf(':')
        val field = if (colon < 0) line else line.substring(0, colon)
        var value = if (colon < 0) "" else line.substring(colon + 1)
        if (value.startsWith(" ")) value = value.substring(1)

        when (field) {
            "data" -> dataLines.add(value)
            "event" -> currentEvent = value
            else -> Unit
        }
    }

    private fun dispatch(out: MutableList<SseEvent>) {
        if (dataLines.isEmpty()) {
            currentEvent = null
            return
        }
        val data = dataLines.joinToString("\n")
        dataLines.clear()
        out.add(SseEvent(currentEvent, data))
        currentEvent = null
    }
}
