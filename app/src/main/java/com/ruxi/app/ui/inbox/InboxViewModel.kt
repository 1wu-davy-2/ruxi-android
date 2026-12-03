package com.ruxi.app.ui.inbox

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.ruxi.app.data.ChatRepository
import com.ruxi.core.database.dao.ConversationSummary
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.stateIn

class InboxViewModel(repository: ChatRepository) : ViewModel() {
    val conversations = repository.conversations()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList<ConversationSummary>())
}
