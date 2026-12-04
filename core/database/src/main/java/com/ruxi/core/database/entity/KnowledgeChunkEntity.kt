package com.ruxi.core.database.entity

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/** 导入内容切成的可检索片段；弱 Agent 只按关键词取 Top-K，不做向量。 */
@Entity(
    tableName = "knowledge_chunks",
    indices = [Index("roleCardId"), Index("batchId")]
)
data class KnowledgeChunkEntity(
    @PrimaryKey val id: String,
    val roleCardId: String,
    val batchId: String,
    val kind: String,
    val title: String,
    val content: String,
    val tokenEstimate: Int,
    val keywords: String,
    val createdAt: Long
)
