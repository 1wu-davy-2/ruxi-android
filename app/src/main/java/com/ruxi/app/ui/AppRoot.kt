package com.ruxi.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.ruxi.app.RuxiApp
import com.ruxi.app.data.LocalProfile
import com.ruxi.app.ui.age.AgeGateScreen
import com.ruxi.app.ui.chat.ChatScreen
import com.ruxi.app.ui.roles.RoleEditScreen
import com.ruxi.app.ui.roles.RoleListScreen
import com.ruxi.app.ui.settings.SettingsScreen
import kotlinx.coroutines.launch

@Composable
fun AppRoot() {
    val context = LocalContext.current
    val app = context.applicationContext as RuxiApp
    val profile by app.container.profileStore.profile.collectAsState(initial = null)
    val scope = rememberCoroutineScope()

    val current = profile
    when {
        current == null -> LoadingScreen()
        !current.adultConfirmed -> AgeGateScreen(
            onConfirm = { nickname, gender, birthDate ->
                scope.launch { app.container.profileStore.save(nickname, gender, birthDate) }
            }
        )
        else -> MainShell(current)
    }
}

@Composable
private fun LoadingScreen() {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF0B0A0F)),
        contentAlignment = Alignment.Center
    ) {
        CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
    }
}

@Composable
private fun MainShell(profile: LocalProfile) {
    var tab by remember { mutableStateOf(0) }
    var chatRoleId by remember { mutableStateOf<String?>(null) }
    var editorVisible by remember { mutableStateOf(false) }
    var editingId by remember { mutableStateOf<String?>(null) }

    val openChat = chatRoleId
    if (openChat != null) {
        ChatScreen(roleId = openChat, onBack = { chatRoleId = null })
        return
    }
    if (editorVisible) {
        RoleEditScreen(
            roleId = editingId,
            onBack = { editorVisible = false; editingId = null },
            onSaved = { editorVisible = false; editingId = null }
        )
        return
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        bottomBar = {
            NavigationBar(containerColor = Color(0xFF121018)) {
                NavigationBarItem(
                    selected = tab == 0,
                    onClick = { tab = 0 },
                    icon = { Text("角") },
                    label = { Text("角色") }
                )
                NavigationBarItem(
                    selected = tab == 1,
                    onClick = { tab = 1 },
                    icon = { Text("设") },
                    label = { Text("设置") }
                )
            }
        }
    ) { padding ->
        Box(Modifier.padding(padding)) {
            when (tab) {
                0 -> RoleListScreen(
                    onOpen = { chatRoleId = it },
                    onEdit = { editingId = it; editorVisible = true },
                    onCreate = { editingId = null; editorVisible = true }
                )
                else -> SettingsScreen(profile = profile)
            }
        }
    }
}
