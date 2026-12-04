package com.ruxi.app.domain

import com.ruxi.core.database.entity.MessageEntity
import com.ruxi.core.database.entity.RoleCardEntity
import com.ruxi.core.network.model.ChatMessage

/**
 * 每轮 prompt 的组装顺序（与 TECH-DESIGN 6.2 一致）：
 * system（规则 + 角色 + 底线/安全词 + 示例）→ 最近历史 → 本轮输入（可含引用）。
 * 场景卡/世界书/摘要在 v0.2 接入。
 */
object PromptAssembler {

    private const val MAX_HISTORY_CHARS = 18_000

    fun systemPrompt(role: RoleCardEntity, userName: String): String = buildString {
        append("你现在是「").append(role.name).append("」，正在与").append(userName)
        append("进行一场私密、成人向的角色扮演对话。\n\n")

        if (role.description.isNotBlank()) {
            append("【人物】\n").append(role.description).append("\n\n")
        }
        if (role.personality.isNotBlank()) {
            append("【性格】\n").append(role.personality).append("\n\n")
        }
        if (role.speechStyle.isNotBlank()) {
            append("【说话方式】\n").append(role.speechStyle).append("\n\n")
        }
        if (role.boundaries.isNotBlank()) {
            append("【底线】\n").append(role.boundaries).append("\n\n")
        }
        if (role.safeword.isNotBlank()) {
            append("【安全词】").append(role.safeword)
            append("。对方一旦说出安全词，立即停止剧情，用平实的语气确认是否继续。\n\n")
        }

        append(
            "【规则】\n" +
                "1. 始终以「${role.name}」的身份、口吻和句长说话，不要跳出角色，不要以 AI 助手口吻解释或总结。\n" +
                "2. 不要替${userName}说话，不要描写${userName}的动作和心理，只写你自己的反应。\n" +
                "3. 不涉及未成年人；不描写违法或造成真实伤害的内容。\n" +
                "4. 回复以对话和细节动作为主，控制在 80–200 字。\n"
        )

        if (role.mesExample.isNotBlank()) {
            append("\n【示例对话】\n").append(role.mesExample).append('\n')
        }
    }

    fun build(
        role: RoleCardEntity,
        userName: String,
        history: List<MessageEntity>,
        userInput: String,
        quote: String?,
        chunks: List<String> = emptyList(),
        summary: String = ""
    ): List<ChatMessage> {
        val messages = mutableListOf<ChatMessage>()
        messages += ChatMessage.system(systemPrompt(role, userName))

        if (summary.isNotBlank()) {
            messages += ChatMessage.system("【此前对话纪要 · 压缩后】\n$summary")
        }
        if (chunks.isNotEmpty()) {
            val body = chunks.mapIndexed { index, text -> "[${index + 1}] $text" }
                .joinToString("\n\n")
            messages += ChatMessage.system(
                "【按需检索的资料片段】只在相关时取用，不要全文复述：\n$body"
            )
        }

        var budget = MAX_HISTORY_CHARS
        val kept = ArrayDeque<MessageEntity>()
        for (message in history.asReversed()) {
            budget -= message.content.length
            if (budget < 0) break
            kept.addFirst(message)
        }
        kept.forEach { message ->
            messages += ChatMessage(
                role = if (message.role == "user") "user" else "assistant",
                content = message.content
            )
        }

        val content = buildString {
            if (!quote.isNullOrBlank()) {
                append("[引用] 你上一句原话：「").append(quote.trim()).append("」\n")
                append("（先接住这句话里的情绪，再往下演，不要复述原话。）\n\n")
            }
            append(userInput.trim())
        }
        messages += ChatMessage.user(content)
        return messages
    }

    val stopSequences: List<String> = listOf("\n用户：", "\n我：")
}
