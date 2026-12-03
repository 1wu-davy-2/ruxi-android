package com.ruxi.app.data.cloud

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.cloudConfigStore by preferencesDataStore(name = "ruxi_cloud")

class CloudConfigStore(private val context: Context) {

    val baseUrl: Flow<String> = context.cloudConfigStore.data.map { prefs ->
        prefs[BASE_URL]?.trimEnd('/')?.takeIf { it.isNotBlank() } ?: DEFAULT_BASE_URL
    }

    suspend fun save(baseUrl: String) {
        context.cloudConfigStore.edit { prefs ->
            val normalized = baseUrl.trim().trimEnd('/')
            if (normalized.isBlank()) prefs.remove(BASE_URL) else prefs[BASE_URL] = normalized
        }
    }

    companion object {
        const val DEFAULT_BASE_URL = "http://101.43.75.72:8000"
        private val BASE_URL = stringPreferencesKey("base_url")
    }
}
