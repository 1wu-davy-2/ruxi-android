package com.ruxi.core.database.entity

import androidx.room.Entity
import androidx.room.PrimaryKey

/** 每轮 Agent 任务都是独立会话，用完后只留计量记录，不继承聊天上下文。 */
@Entity(tableName = "agent_runs")
data class AgentRunEntity(
    @PrimaryKey val id: String,
    val purpose: String,
    val model: String,
    val inputTokens: Int,
    val outputTokens: Int,
    val contextUsed: Int,
    val contextLimit: Int,
    val note: String = "",
    val createdAt: Long
)
