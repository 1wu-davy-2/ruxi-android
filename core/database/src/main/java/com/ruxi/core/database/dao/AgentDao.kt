package com.ruxi.core.database.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import com.ruxi.core.database.entity.AgentRunEntity
import com.ruxi.core.database.entity.ImportBatchEntity
import com.ruxi.core.database.entity.KnowledgeChunkEntity
import kotlinx.coroutines.flow.Flow

@Dao
interface ImportBatchDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(batch: ImportBatchEntity)

    @Query("SELECT * FROM import_batches ORDER BY createdAt DESC")
    fun observeBatches(): Flow<List<ImportBatchEntity>>

    @Query("SELECT COUNT(*) FROM import_batches")
    suspend fun count(): Int
}

@Dao
interface KnowledgeChunkDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertAll(chunks: List<KnowledgeChunkEntity>)

    @Query("SELECT * FROM knowledge_chunks WHERE roleCardId = :roleCardId")
    suspend fun forRole(roleCardId: String): List<KnowledgeChunkEntity>

    @Query("DELETE FROM knowledge_chunks WHERE batchId = :batchId")
    suspend fun deleteByBatch(batchId: String)
}

@Dao
interface AgentRunDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(run: AgentRunEntity)

    @Query("SELECT * FROM agent_runs ORDER BY createdAt DESC LIMIT :limit")
    suspend fun recent(limit: Int): List<AgentRunEntity>

    @Query("SELECT COALESCE(SUM(inputTokens + outputTokens), 0) FROM agent_runs")
    suspend fun totalTokens(): Int
}
