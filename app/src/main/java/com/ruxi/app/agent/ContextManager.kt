package com.ruxi.app.agent

import com.ruxi.app.data.imports.ImportedRole
import com.ruxi.core.database.RuxiDatabase
import com.ruxi.core.database.entity.MessageEntity
import org.json.JSONObject

/** 压缩与字段抽取：两种任务都是独立会话，用完即弃。 */
class ContextManager(
    private val db: RuxiDatabase,
    private val agents: AgentRepository
) {

    companion object {
        const val KEEP_TAIL = 4
        private const val COMPACT_SYSTEM =
            "你是上下文压缩器。把较早的对话压成一份不超过 400 字的结构化纪要：" +
                "保留已确认的事实、人物关系、关键决定、未解决的约定与用户明确提出的边界；" +
                "删除寒暄、重复与冗余描写。只输出纪要正文，不要解释、不要加标题。"
        private const val EXTRACT_SYSTEM =
            "你是资料结构化器。只输出一个 JSON 对象，字段为 " +
                "name, tagline, description, personality, speechStyle, boundaries, mesExample。" +
                "缺失字段填空字符串。不要输出 markdown 代码块、不要解释。"
    }

    /**
     * 压缩 boundary 之前的消息；旧消息本地仍保留（compacted=1），只是不再送进 prompt，
     * 因此比「压缩后不可恢复」的桌面 Agent 更友好。
     */
    suspend fun compact(
        conversationId: String,
        contextUsed: Int,
        contextLimit: Int
    ): Result<String> = runCatching {
        val active = db.chatDao().activeMessages(conversationId)
        if (active.size <= KEEP_TAIL) throw IllegalStateException("当前没有可压缩的历史")

        val older = active.dropLast(KEEP_TAIL)
        val transcript = buildString {
            older.forEach { message ->
                append(if (message.role == "user") "我：" else "对方：")
                append(message.content.trim()).append('\n')
            }
        }
        val summary = agents.runTask(
            system = COMPACT_SYSTEM,
            prompt = transcript.take(24_000),
            purpose = "COMPACT",
            maxTokens = 600,
            contextUsed = contextUsed,
            contextLimit = contextLimit
        ).getOrThrow().text
        if (summary.isBlank()) throw IllegalStateException("压缩结果为空，已保留原上下文")

        val boundary = System.currentTimeMillis()
        db.chatDao().markCompacted(older.map { it.id })
        val remainingTokens = ContextMeter.estimate(summary) +
            db.chatDao().activeMessages(conversationId).sumOf { ContextMeter.estimate(it.content) }
        db.chatDao().saveCompaction(conversationId, remainingTokens, boundary, summary)
        summary
    }

    /** 纯文本的可选字段抽取：一次独立会话，输出严格 JSON。 */
    suspend fun extractRole(
        rawText: String,
        fileName: String,
        contextLimit: Int
    ): Result<ImportedRole> = runCatching {
        val result = agents.runTask(
            system = EXTRACT_SYSTEM,
            prompt = "文件名：$fileName\n\n${rawText.take(12_000)}",
            purpose = "AGENT_EXTRACT",
            maxTokens = 700,
            contextUsed = 0,
            contextLimit = contextLimit
        ).getOrThrow().text
        val start = result.indexOf('{')
        val end = result.lastIndexOf('}')
        if (start < 0 || end <= start) throw IllegalStateException("字段抽取结果不是 JSON")
        val obj = JSONObject(result.substring(start, end + 1))
        ImportedRole(
            name = obj.optString("name").ifBlank { fileName.substringBeforeLast('.') },
            tagline = obj.optString("tagline"),
            description = obj.optString("description"),
            personality = obj.optString("personality"),
            speechStyle = obj.optString("speechStyle"),
            boundaries = obj.optString("boundaries"),
            mesExample = obj.optString("mesExample")
        )
    }

    suspend fun promptPrefix(conversationId: String): String =
        db.chatDao().conversationById(conversationId)?.summary.orEmpty()

    fun estimatedTokens(messages: List<MessageEntity>): Int =
        messages.sumOf { ContextMeter.estimate(it.content) }
}
