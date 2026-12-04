package com.ruxi.app.data.imports

enum class ImportType { ROLE_CARD, CHAT_LOG, RAW_TEXT }

enum class FieldStatus { COMPLETE, DEGRADED, SKIPPED }

data class FieldResult(
    val field: String,
    val status: FieldStatus,
    val note: String
)

data class ImportReport(
    val sourcePlatform: String,
    val fileName: String,
    val type: ImportType,
    val fields: List<FieldResult>,
    val charCount: Int,
    val needsAiExtract: Boolean
) {
    val completeCount: Int get() = fields.count { it.status == FieldStatus.COMPLETE }
    val degradedCount: Int get() = fields.count { it.status == FieldStatus.DEGRADED }
    val skippedCount: Int get() = fields.count { it.status == FieldStatus.SKIPPED }
}

data class ImportedRole(
    val name: String,
    val tagline: String = "",
    val description: String = "",
    val personality: String = "",
    val speechStyle: String = "",
    val boundaries: String = "",
    val mesExample: String = "",
    val firstMessage: String = ""
)

data class ImportedChunk(
    val kind: String,
    val title: String,
    val content: String
)

data class ImportDraft(
    val report: ImportReport,
    val roles: List<ImportedRole>,
    val chunks: List<ImportedChunk>,
    val rawPayload: String
)
