package com.ruxi.app.agent

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.floatPreferencesKey
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.ruxi.app.data.imports.AgentSettings
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.agentDataStore by preferencesDataStore(name = "ruxi_agent")

data class AgentConfig(
    val contextLimit: Int = AgentSettings.DEFAULT_CONTEXT_LIMIT,
    val compactRatio: Float = AgentSettings.DEFAULT_COMPACT_RATIO,
    val autoCompact: Boolean = true
)

class AgentSettingsStore(private val context: Context) {

    val config: Flow<AgentConfig> = context.agentDataStore.data.map { prefs ->
        AgentConfig(
            contextLimit = (prefs[CONTEXT_LIMIT] ?: AgentSettings.DEFAULT_CONTEXT_LIMIT)
                .coerceIn(8_000, 2_000_000),
            compactRatio = (prefs[COMPACT_RATIO] ?: AgentSettings.DEFAULT_COMPACT_RATIO)
                .coerceIn(0.2f, 0.95f),
            autoCompact = prefs[AUTO_COMPACT] ?: true
        )
    }

    suspend fun save(config: AgentConfig) {
        context.agentDataStore.edit { prefs ->
            prefs[CONTEXT_LIMIT] = config.contextLimit.coerceIn(8_000, 2_000_000)
            prefs[COMPACT_RATIO] = config.compactRatio.coerceIn(0.2f, 0.95f)
            prefs[AUTO_COMPACT] = config.autoCompact
        }
    }

    private companion object {
        val CONTEXT_LIMIT = intPreferencesKey("context_limit")
        val COMPACT_RATIO = floatPreferencesKey("compact_ratio")
        val AUTO_COMPACT = booleanPreferencesKey("auto_compact")
    }
}
