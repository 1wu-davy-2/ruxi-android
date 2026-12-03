package com.ruxi.app.ui.roles

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.ruxi.app.data.RoleRepository
import com.ruxi.core.database.entity.RoleCardEntity
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.stateIn

class RoleListViewModel(repository: RoleRepository) : ViewModel() {

    val roles = repository.observeAll()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList<RoleCardEntity>())
}
