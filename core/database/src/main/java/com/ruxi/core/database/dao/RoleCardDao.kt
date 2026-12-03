package com.ruxi.core.database.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import com.ruxi.core.database.entity.RoleCardEntity
import kotlinx.coroutines.flow.Flow

@Dao
interface RoleCardDao {

    @Query("SELECT * FROM role_cards ORDER BY updatedAt DESC")
    fun observeAll(): Flow<List<RoleCardEntity>>

    @Query("SELECT * FROM role_cards WHERE id = :id")
    fun observe(id: String): Flow<RoleCardEntity?>

    @Query("SELECT * FROM role_cards WHERE id = :id")
    suspend fun get(id: String): RoleCardEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(card: RoleCardEntity)

    @Query("DELETE FROM role_cards WHERE id = :id")
    suspend fun delete(id: String)

    @Query("SELECT COUNT(*) FROM role_cards")
    suspend fun countRoles(): Int
}
