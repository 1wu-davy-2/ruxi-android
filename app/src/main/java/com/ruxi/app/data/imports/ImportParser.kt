package com.ruxi.app.data.imports

import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.nio.charset.StandardCharsets

/**
 * 纯本地解析器：结构化格式零 token；只有纯文本才标记 needsAiExtract。
 * 参考 OMate / Reverie 的「转化报告」思路，未识别字段不丢，降级为可检索片段。
 */
object ImportParser {

    fun parse(fileName: String, bytes: ByteArray): ImportDraft {
        val lower = fileName.lowercase()
        return when {
            lower.endsWith(".png") -> parsePng(fileName, bytes)
            lower.endsWith(".jsonl") || lower.endsWith(".ndjson") -> parseJsonl(fileName, bytes)
            lower.endsWith(".json") -> parseJson(fileName, bytes)
            else -> parseRawText(fileName, bytes)
        }
    }

    private fun textOf(bytes: ByteArray): String =
        String(bytes, StandardCharsets.UTF_8)

    private fun chunksFromText(text: String, kind: String): List<ImportedChunk> {
        val clean = text.trim()
        if (clean.isEmpty()) return emptyList()
        val parts = mutableListOf<String>()
        var buffer = StringBuilder()
        for (line in clean.lines()) {
            val candidate = line.trim()
            if (buffer.length + candidate.length > 800 && buffer.isNotBlank()) {
                parts += buffer.toString()
                buffer = StringBuilder()
            }
            if (candidate.isEmpty()) {
                if (buffer.isNotBlank()) {
                    parts += buffer.toString()
                    buffer = StringBuilder()
                }
            } else {
                if (buffer.isNotEmpty()) buffer.append('\n')
                buffer.append(candidate)
            }
        }
        if (buffer.isNotBlank()) parts += buffer.toString()
        return parts.mapIndexed { index, part ->
            ImportedChunk(kind, "片段 ${index + 1}", part)
        }
    }

    private fun parseRawText(fileName: String, bytes: ByteArray): ImportDraft {
        val text = textOf(bytes)
        val name = fileName.substringBeforeLast('.').ifBlank { "导入资料" }
        val fields = listOf(
            FieldResult("纯文本切分", FieldStatus.COMPLETE, "按段切成可检索片段"),
            FieldResult("角色字段抽取", FieldStatus.DEGRADED, "可选：让模型做一次字段抽取"),
            FieldResult("平台专属宏", FieldStatus.SKIPPED, "纯文本无宏")
        )
        val role = ImportedRole(
            name = name,
            tagline = "导入 · ${fileName.substringAfterLast('.', "txt")}",
            description = "由本地文件导入，资料片段可在聊天时按需检索。"
        )
        return ImportDraft(
            report = ImportReport("纯文本 / Markdown", fileName, ImportType.RAW_TEXT, fields, text.length, true),
            roles = listOf(role),
            chunks = chunksFromText(text, "RAW"),
            rawPayload = text.take(20_000)
        )
    }

    private fun parseJsonl(fileName: String, bytes: ByteArray): ImportDraft {
        val text = textOf(bytes)
        val dialogue = StringBuilder()
        var count = 0
        for (line in text.lines()) {
            val trimmed = line.trim()
            if (trimmed.isEmpty()) continue
            val obj = runCatching { JSONObject(trimmed) }.getOrNull() ?: continue
            val mes = obj.optString("mes").ifBlank { obj.optString("content") }
            if (mes.isBlank()) continue
            val isUser = obj.optBoolean("is_user") || obj.optString("role") == "user"
            val speaker = if (isUser) "我" else obj.optString("name").ifBlank { "对方" }
            dialogue.append(speaker).append("：").append(mes.trim()).append('\n')
            count++
        }
        return buildChatDraft(
            fileName = fileName,
            source = "JSONL 聊天记录",
            title = fileName.substringBeforeLast('.'),
            text = dialogue.toString(),
            fields = listOf(
                FieldResult("消息正文", FieldStatus.COMPLETE, "共 $count 条"),
                FieldResult("swipes / 分支", FieldStatus.DEGRADED, "合并为线性对话"),
                FieldResult("图片附件", FieldStatus.SKIPPED, "本地不还原附件")
            )
        )
    }

    private fun parseJson(fileName: String, bytes: ByteArray): ImportDraft {
        val text = textOf(bytes)
        if (text.trimStart().startsWith("[")) return parseChatGpt(fileName, text)
        val root = runCatching { JSONObject(text) }.getOrNull()
            ?: return parseRawText(fileName, bytes)

        val data = root.optJSONObject("data") ?: root
        val spec = root.optString("spec_version").ifBlank { root.optString("spec") }
        val source = when {
            spec.startsWith("chara_card_v3") || spec == "3" -> "SillyTavern V3"
            data.has("name") -> "SillyTavern V2 / 角色卡"
            else -> "通用 JSON"
        }

        val name = data.optString("name").ifBlank { fileName.substringBeforeLast('.') }
        val description = buildString {
            append(data.optString("description"))
            val scenario = data.optString("scenario")
            if (scenario.isNotBlank()) {
                if (isNotEmpty()) append("\n\n")
                append("【场景】\n").append(scenario)
            }
        }.trim()
        val personality = data.optString("personality")
        val mesExample = data.optString("mes_example")
        val firstMessage = data.optString("first_mes")
        val speechStyle = data.optString("post_history_instructions")

        val fields = mutableListOf<FieldResult>()
        fields += FieldResult("名称 / 描述 / 性格", FieldStatus.COMPLETE, "直接映射到角色卡")
        fields += FieldResult("开场白 / 示例对话", FieldStatus.COMPLETE, "保留原文")
        if (speechStyle.isNotBlank()) {
            fields += FieldResult("说话方式", FieldStatus.COMPLETE, "由 post_history_instructions 映射")
        } else {
            fields += FieldResult("说话方式", FieldStatus.SKIPPED, "源卡未提供，可在编辑页补充")
        }

        val chunks = mutableListOf<ImportedChunk>()
        val greetings = data.optJSONArray("alternate_greetings")
        if (greetings != null && greetings.length() > 0) {
            val joined = (0 until greetings.length()).joinToString("\n---\n") { greetings.optString(it) }
            chunks += chunksFromText(joined, "GREETING")
            fields += FieldResult("备用问候语", FieldStatus.DEGRADED, "转为可检索片段")
        }
        val book = data.optJSONObject("character_book")
        val entries = book?.optJSONArray("entries")
        if (entries != null && entries.length() > 0) {
            val lore = (0 until entries.length()).joinToString("\n") {
                val entry = entries.optJSONObject(it) ?: JSONObject()
                val keys = entry.optJSONArray("keys")?.let { arr ->
                    (0 until arr.length()).joinToString("、") { arr.optString(it) }
                }.orEmpty()
                "[${entry.optString("comment").ifBlank { keys }}] ${entry.optString("content")}"
            }
            chunks += chunksFromText(lore, "LORE")
            fields += FieldResult("世界书 / Lore", FieldStatus.DEGRADED, "转为本地检索片段，不再常驻提示词")
        }
        val systemPrompt = data.optString("system_prompt")
        if (systemPrompt.isNotBlank()) {
            chunks += chunksFromText(systemPrompt, "INSTRUCTION")
            fields += FieldResult("系统提示词", FieldStatus.DEGRADED, "转为片段，避免每轮重复消耗")
        }
        if (text.contains("{{random") || text.contains("{{roll") || text.contains("{{setvar")) {
            fields += FieldResult("平台专属宏", FieldStatus.SKIPPED, "{{random}} / {{roll}} / {{setvar}} 暂不支持")
        }

        val role = ImportedRole(
            name = name,
            tagline = "导入 · $source",
            description = description,
            personality = personality,
            speechStyle = speechStyle,
            boundaries = data.optString("creator_notes").ifBlank { "不替我做决定；安全词优先。" },
            mesExample = mesExample.replace("{{char}}", name).replace("{{user}}", "我"),
            firstMessage = firstMessage.replace("{{char}}", name).replace("{{user}}", "我")
        )
        return ImportDraft(
            report = ImportReport(source, fileName, ImportType.ROLE_CARD, fields, text.length, false),
            roles = listOf(role),
            chunks = chunks,
            rawPayload = text.take(20_000)
        )
    }

    private fun parseChatGpt(fileName: String, text: String): ImportDraft {
        val array = runCatching { JSONArray(text) }.getOrNull()
            ?: return parseRawText(fileName, text.toByteArray(StandardCharsets.UTF_8))
        val dialogue = StringBuilder()
        var title = ""
        var count = 0
        for (i in 0 until array.length()) {
            val conversation = array.optJSONObject(i) ?: continue
            if (title.isBlank()) title = conversation.optString("title").ifBlank { "ChatGPT 导出" }
            val mapping = conversation.optJSONObject("mapping") ?: continue
            val nodes = mutableListOf<Pair<Long, Pair<String, String>>>()
            val keys = mapping.keys()
            while (keys.hasNext()) {
                val node = mapping.optJSONObject(keys.next()) ?: continue
                val message = node.optJSONObject("message") ?: continue
                val author = message.optJSONObject("author")?.optString("role").orEmpty()
                if (author != "user" && author != "assistant") continue
                val parts = message.optJSONObject("content")?.optJSONArray("parts")
                val body = (0 until (parts?.length() ?: 0))
                    .joinToString("\n") { parts?.optString(it).orEmpty() }
                    .trim()
                if (body.isEmpty()) continue
                val time = message.optDouble("create_time", 0.0)
                nodes += (time * 1000).toLong() to (author to body)
            }
            nodes.sortedBy { it.first }.forEach { (_, pair) ->
                val speaker = if (pair.first == "user") "我" else "对方"
                dialogue.append(speaker).append("：").append(pair.second).append('\n')
                count++
            }
        }
        return buildChatDraft(
            fileName = fileName,
            source = "ChatGPT conversations.json",
            title = title,
            text = dialogue.toString(),
            fields = listOf(
                FieldResult("消息正文", FieldStatus.COMPLETE, "共 $count 条，按时间排序"),
                FieldResult("工具调用 / 附件", FieldStatus.SKIPPED, "导出中不含可还原内容"),
                FieldResult("角色设定", FieldStatus.DEGRADED, "聊天记录不含角色卡")
            )
        )
    }

    private fun buildChatDraft(
        fileName: String,
        source: String,
        title: String,
        text: String,
        fields: List<FieldResult>
    ): ImportDraft {
        val role = ImportedRole(
            name = title.ifBlank { fileName.substringBeforeLast('.') },
            tagline = "导入 · 聊天记录",
            description = "由 $source 导入的历史对话，按需检索片段注入，不全量送入上下文。"
        )
        return ImportDraft(
            report = ImportReport(source, fileName, ImportType.CHAT_LOG, fields, text.length, false),
            roles = listOf(role),
            chunks = chunksFromText(text, "CHAT"),
            rawPayload = text.take(20_000)
        )
    }

    private fun parsePng(fileName: String, bytes: ByteArray): ImportDraft {
        val embedded = extractPngText(bytes)
        if (embedded != null) {
            return parseJson(fileName, embedded.toByteArray(StandardCharsets.UTF_8))
        }
        val draft = parseRawText(fileName, byteArrayOf())
        return draft.copy(
            report = draft.report.copy(sourcePlatform = "PNG 角色卡（未读到元数据）")
        )
    }

    /** 读 PNG tEXt chunk：SillyTavern 把角色卡 JSON base64 存在 chara / ccv3 关键字里。 */
    private fun extractPngText(bytes: ByteArray): String? {
        if (bytes.size < 16) return null
        var offset = 8
        while (offset + 12 <= bytes.size) {
            val length = readInt(bytes, offset)
            if (length < 0 || length > 8 * 1024 * 1024) return null
            val type = String(bytes, offset + 4, 4, StandardCharsets.US_ASCII)
            val dataStart = offset + 8
            val dataEnd = dataStart + length
            if (dataEnd > bytes.size) return null
            if (type == "tEXt" || type == "zTXt") {
                val raw = bytes.copyOfRange(dataStart, dataEnd)
                val zero = raw.indexOf(0.toByte())
                if (zero > 0) {
                    val keyword = String(raw, 0, zero, StandardCharsets.US_ASCII)
                    if (keyword == "chara" || keyword == "ccv3") {
                        val payload = String(raw, zero + 1, raw.size - zero - 1, StandardCharsets.US_ASCII)
                        return runCatching {
                            String(Base64.decode(payload.trim(), Base64.DEFAULT), StandardCharsets.UTF_8)
                        }.getOrNull()
                    }
                }
            }
            offset = dataEnd + 4
            if (type == "IEND") break
        }
        return null
    }

    private fun readInt(bytes: ByteArray, offset: Int): Int =
        ((bytes[offset].toInt() and 0xFF) shl 24) or
            ((bytes[offset + 1].toInt() and 0xFF) shl 16) or
            ((bytes[offset + 2].toInt() and 0xFF) shl 8) or
            (bytes[offset + 3].toInt() and 0xFF)
}
