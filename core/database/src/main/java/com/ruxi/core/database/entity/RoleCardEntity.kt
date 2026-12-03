package com.ruxi.core.database.entity

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "role_cards")
data class RoleCardEntity(
    @PrimaryKey val id: String,
    val name: String,
    val tagline: String = "",
    val description: String = "",
    val personality: String = "",
    val speechStyle: String = "",
    val boundaries: String = "",
    val safeword: String = "",
    val mesExample: String = "",
    val createdAt: Long,
    val updatedAt: Long
)
