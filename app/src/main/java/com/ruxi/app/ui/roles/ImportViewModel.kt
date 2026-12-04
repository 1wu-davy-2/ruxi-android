package com.ruxi.app.ui.roles

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.ruxi.app.agent.AgentSettingsStore
import com.ruxi.app.agent.ContextManager
import com.ruxi.app.data.imports.ImportDraft
import com.ruxi.app.data.imports.ImportParser
import com.ruxi.app.data.imports.ImportRepository
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class ImportViewModel(
    private val appContext: Context,
    private val importRepository: ImportRepository,
    private val contextManager: ContextManager,
    private val settingsStore: AgentSettingsStore
) : ViewModel() {

    var draft by mutableStateOf<ImportDraft?>(null)
        private set
    var busy by mutableStateOf(false)
        private set
    var error by mutableStateOf<String?>(null)
        private set
    var notice by mutableStateOf<String?>(null)
        private set
    var useAiExtract by mutableStateOf(false)

    fun load(uri: Uri) {
        if (busy) return
        viewModelScope.launch {
            busy = true
            error = null
            notice = null
            val result = withContext(Dispatchers.IO) {
                val name = displayName(uri)
                val bytes = appContext.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                    ?: return@withContext null
                name to bytes
            }
            if (result == null) {
                error = "读不到文件内容，请换个文件重试"
            } else {
                val parsed = runCatching { ImportParser.parse(result.first, result.second) }
                parsed.onSuccess {
                    draft = it
                    useAiExtract = false
                }.onFailure {
                    error = it.message ?: "解析失败，请确认文件格式"
                }
            }
            busy = false
        }
    }

    fun confirm() {
        val current = draft ?: return
        if (busy) return
        viewModelScope.launch {
            busy = true
            error = null
            val finalDraft = if (useAiExtract && current.report.needsAiExtract) {
                val limit = settingsStore.config.first().contextLimit
                contextManager.extractRole(
                    current.rawPayload, current.report.fileName, limit
                ).fold(
                    onSuccess = { role -> current.copy(roles = listOf(role) + current.roles.drop(1)) },
                    onFailure = { current }
                )
            } else {
                current
            }
            runCatching { importRepository.commit(finalDraft) }
                .onSuccess { count ->
                    notice = "已导入 $count 个预设、${finalDraft.chunks.size} 个资料片段，存入本机数据库"
                    draft = null
                }
                .onFailure { error = it.message ?: "写入本地数据库失败" }
            busy = false
        }
    }

    fun dismiss() {
        draft = null
        error = null
    }

    fun clearNotice() {
        notice = null
    }

    private fun displayName(uri: Uri): String {
        appContext.contentResolver.query(uri, null, null, null, null)?.use { cursor ->
            val index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (index >= 0 && cursor.moveToFirst()) {
                val name = cursor.getString(index)
                if (!name.isNullOrBlank()) return name
            }
        }
        return uri.lastPathSegment?.substringAfterLast('/') ?: "import.txt"
    }
}
