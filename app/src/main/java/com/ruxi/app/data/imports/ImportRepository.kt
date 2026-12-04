package com.ruxi.app.data.imports

import com.ruxi.app.agent.ContextMeter
import com.ruxi.core.database.RuxiDatabase
import com.ruxi.core.database.entity.AgentRunEntity
import com.ruxi.core.database.entity.ImportBatchEntity
import com.ruxi.core.database.entity.KnowledgeChunkEntity
import com.ruxi.core.database.entity.RoleCardEntity
import java.util.UUID

/** 把转化报告确认后的草稿写入本地 SQLite；原始文件由调用方存 filesDir。 */
class ImportRepository(private val db: RuxiDatabase) {

    suspend fun commit(draft: ImportDraft): Int {
        val now = System.currentTimeMillis()
        val batchId = UUID.randomUUID().toString()
        val report = draft.report

        db.importBatchDao().insert(
            ImportBatchEntity(
                id = batchId,
                sourcePlatform = report.sourcePlatform,
                fileName = report.fileName,
                type = report.type.name,
                itemCount = draft.roles.size,
                charCount = report.charCount,
                chunkCount = draft.chunks.size,
                status = "COMMITTED",
                reportJson = "",
                createdAt = now
            )
        )

        var primaryRoleId = ""
        draft.roles.forEach { role ->
            val cardId = UUID.randomUUID().toString()
            if (primaryRoleId.isEmpty()) primaryRoleId = cardId
            db.roleCardDao().upsert(
                RoleCardEntity(
                    id = cardId,
                    name = role.name,
                    tagline = role.tagline,
                    description = role.description,
                    personality = role.personality,
                    speechStyle = role.speechStyle,
                    boundaries = role.boundaries,
                    safeword = "红灯",
                    mesExample = role.mesExample,
                    sourcePlatform = report.sourcePlatform,
                    importBatchId = batchId,
                    contextLimit = AgentSettings.DEFAULT_CONTEXT_LIMIT,
                    rawPayload = draft.rawPayload,
                    createdAt = now,
                    updatedAt = now
                )
            )
        }

        val chunks = draft.chunks.map { chunk ->
            KnowledgeChunkEntity(
                id = UUID.randomUUID().toString(),
                roleCardId = primaryRoleId,
                batchId = batchId,
                kind = chunk.kind,
                title = chunk.title,
                content = chunk.content,
                tokenEstimate = ContextMeter.estimate(chunk.content),
                keywords = keywordsOf(chunk.title + " " + chunk.content),
                createdAt = now
            )
        }
        if (chunks.isNotEmpty()) db.knowledgeChunkDao().insertAll(chunks)

        db.agentRunDao().insert(
            AgentRunEntity(
                id = UUID.randomUUID().toString(),
                purpose = "IMPORT_PARSE",
                model = "local",
                inputTokens = 0,
                outputTokens = 0,
                contextUsed = 0,
                contextLimit = AgentSettings.DEFAULT_CONTEXT_LIMIT,
                note = "${report.fileName} · 完整 ${report.completeCount} / 降级 ${report.degradedCount} / 暂缓 ${report.skippedCount}",
                createdAt = now
            )
        )
        return draft.roles.size
    }

    private fun keywordsOf(text: String): String =
        text.filter { it.isLetterOrDigit() || it == ' ' }
            .split(' ')
            .filter { it.length in 2..12 }
            .distinct()
            .take(12)
            .joinToString(",")
}

object AgentSettings {
    const val DEFAULT_CONTEXT_LIMIT = 1_000_000
    const val DEFAULT_COMPACT_RATIO = 0.50f
}
