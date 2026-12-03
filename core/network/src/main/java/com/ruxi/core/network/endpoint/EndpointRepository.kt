package com.ruxi.core.network.endpoint

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.ruxi.core.network.model.EndpointProfile
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

private val Context.profileDataStore by preferencesDataStore(name = "ruxi_profiles")

/**
 * 接入点仓库：只存非敏感字段；API Key 走 SecretStore。
 * Base URL 是运行期数据，改完立即生效，不需要重新编译。
 */
class EndpointRepository(
    private val context: Context,
    private val json: Json
) {

    fun activeProfile(): Flow<EndpointProfile?> = context.profileDataStore.data.map { prefs ->
        prefs[ACTIVE_PROFILE]?.let { raw ->
            runCatching { json.decodeFromString<EndpointProfile>(raw) }.getOrNull()
        }
    }

    suspend fun save(profile: EndpointProfile) {
        context.profileDataStore.edit { prefs ->
            prefs[ACTIVE_PROFILE] = json.encodeToString(profile)
        }
    }

    private companion object {
        val ACTIVE_PROFILE = stringPreferencesKey("active_profile")
    }
}
