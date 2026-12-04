package com.ruxi.app.data

import com.ruxi.core.database.dao.RoleCardDao
import com.ruxi.core.database.entity.RoleCardEntity
import kotlinx.coroutines.flow.Flow
import java.util.UUID

class RoleRepository(private val dao: RoleCardDao) {

    fun observeAll(): Flow<List<RoleCardEntity>> = dao.observeAll()

    fun observe(id: String): Flow<RoleCardEntity?> = dao.observe(id)

    suspend fun get(id: String): RoleCardEntity? = dao.get(id)

    suspend fun save(
        id: String?,
        name: String,
        tagline: String,
        description: String,
        personality: String,
        speechStyle: String,
        boundaries: String,
        safeword: String,
        mesExample: String
    ): String {
        val now = System.currentTimeMillis()
        val existing = id?.takeIf { it.isNotBlank() }?.let { dao.get(it) }
        val cardId = existing?.id ?: UUID.randomUUID().toString()
        dao.upsert(
            RoleCardEntity(
                id = cardId,
                name = name.trim(),
                tagline = tagline.trim(),
                description = description.trim(),
                personality = personality.trim(),
                speechStyle = speechStyle.trim(),
                boundaries = boundaries.trim(),
                safeword = safeword.trim(),
                mesExample = mesExample.trim(),
                sourcePlatform = existing?.sourcePlatform ?: "",
                importBatchId = existing?.importBatchId,
                contextLimit = existing?.contextLimit ?: 1_000_000,
                rawPayload = existing?.rawPayload ?: "",
                createdAt = existing?.createdAt ?: now,
                updatedAt = now
            )
        )
        return cardId
    }

    suspend fun seed(card: RoleCardEntity) = dao.upsert(card)

    suspend fun count(): Int = dao.countRoles()

    suspend fun delete(id: String) = dao.delete(id)
}
