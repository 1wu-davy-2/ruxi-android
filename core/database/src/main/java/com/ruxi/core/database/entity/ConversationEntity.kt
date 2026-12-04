package com.ruxi.core.database.entity

import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.PrimaryKey

@Entity(
    tableName = "conversations",
    foreignKeys = [
        ForeignKey(
            entity = RoleCardEntity::class,
            parentColumns = ["id"],
            childColumns = ["roleCardId"],
            onDelete = ForeignKey.CASCADE
        )
    ],
    indices = [Index("roleCardId")]
)
data class ConversationEntity(
    @PrimaryKey val id: String,
    val roleCardId: String,
    val title: String = "",
    val model: String = "",
    val createdAt: Long,
    val updatedAt: Long,
    val deletedAt: Long? = null,
    val dirty: Boolean = true,
    val contextUsed: Int = 0,
    val contextLimit: Int = 1_000_000,
    val compactBoundaryAt: Long? = null,
    val summary: String = ""
)
