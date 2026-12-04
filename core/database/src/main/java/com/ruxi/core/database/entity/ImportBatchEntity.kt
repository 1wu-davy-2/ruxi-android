package com.ruxi.core.database.entity

import androidx.room.Entity
import androidx.room.PrimaryKey

/** 一次导入的归档信息；原始文件存 filesDir，不进数据库。 */
@Entity(tableName = "import_batches")
data class ImportBatchEntity(
    @PrimaryKey val id: String,
    val sourcePlatform: String,
    val fileName: String,
    val type: String,
    val itemCount: Int,
    val charCount: Int,
    val chunkCount: Int,
    val status: String,
    val reportJson: String = "",
    val createdAt: Long
)
