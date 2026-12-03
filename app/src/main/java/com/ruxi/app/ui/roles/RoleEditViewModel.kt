package com.ruxi.app.ui.roles

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.ruxi.app.data.RoleRepository
import kotlinx.coroutines.launch

class RoleEditViewModel(
    private val repository: RoleRepository,
    private val roleId: String?
) : ViewModel() {

    var name by mutableStateOf("")
    var tagline by mutableStateOf("")
    var description by mutableStateOf("")
    var personality by mutableStateOf("")
    var speechStyle by mutableStateOf("")
    var boundaries by mutableStateOf("")
    var safeword by mutableStateOf("")
    var mesExample by mutableStateOf("")
    var error by mutableStateOf<String?>(null)
    var saved by mutableStateOf(false)
        private set

    init {
        if (!roleId.isNullOrBlank()) {
            viewModelScope.launch {
                repository.get(roleId)?.let { card ->
                    name = card.name
                    tagline = card.tagline
                    description = card.description
                    personality = card.personality
                    speechStyle = card.speechStyle
                    boundaries = card.boundaries
                    safeword = card.safeword
                    mesExample = card.mesExample
                }
            }
        }
    }

    fun save() {
        if (name.isBlank()) {
            error = "角色需要一个名字"
            return
        }
        if (safeword.isBlank()) {
            error = "请设置一个安全词（例如「红灯」）"
            return
        }
        error = null
        viewModelScope.launch {
            repository.save(
                id = roleId,
                name = name,
                tagline = tagline,
                description = description,
                personality = personality,
                speechStyle = speechStyle,
                boundaries = boundaries,
                safeword = safeword,
                mesExample = mesExample
            )
            saved = true
        }
    }
}
