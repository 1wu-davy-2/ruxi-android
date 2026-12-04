package com.ruxi.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Email
import androidx.compose.material.icons.filled.Face
import androidx.compose.material.icons.filled.Person
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.ruxi.app.RuxiApp
import com.ruxi.app.data.LocalProfile
import com.ruxi.app.data.ProfileState
import com.ruxi.app.data.cloud.CloudConfigStore
import com.ruxi.app.data.cloud.CloudSession
import com.ruxi.app.data.cloud.CloudUser
import com.ruxi.app.ui.account.AccountScreen
import com.ruxi.app.ui.account.AccountViewModel
import com.ruxi.app.ui.account.AuthScreen
import com.ruxi.app.ui.chat.ChatScreen
import com.ruxi.app.ui.inbox.InboxScreen
import com.ruxi.app.ui.onboarding.OnboardingScreen
import com.ruxi.app.ui.roles.RoleEditScreen
import com.ruxi.app.ui.roles.RoleListScreen
import com.ruxi.app.ui.settings.SettingsScreen
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

@Composable
fun AppRoot() {
    val context = LocalContext.current
    val app = context.applicationContext as RuxiApp
    val container = app.container
    val scope = rememberCoroutineScope()

    val profileState by container.profileStore.state.collectAsState(initial = ProfileState.Loading)
    val session by container.cloudAuthRepository.session.collectAsState()
    val onboardingDone by container.profileStore.onboardingDone.collectAsState(initial = false)
    var showOnboarding by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) { container.cloudAuthRepository.bootstrap() }

    // 登录后用云端资料生成本机档案；首次登录弹出新手指引。
    LaunchedEffect(session, profileState, onboardingDone) {
        val signed = session as? CloudSession.SignedIn
        if (signed == null) {
            showOnboarding = false
            return@LaunchedEffect
        }
        if (profileState is ProfileState.Missing) {
            container.profileStore.saveFromCloud(
                username = signed.user.username,
                gender = signed.user.gender,
                birthDate = signed.user.birthDate
            )
        }
        if (!onboardingDone) showOnboarding = true
    }

    // copy 到局部 val 才能 smart cast（collectAsState 的委托属性不支持）
    val cloudSession = session
    val localProfileState = profileState
    val bootLoading = localProfileState is ProfileState.Loading || cloudSession is CloudSession.Loading
    when {
        bootLoading -> LoadingScreen()

        cloudSession is CloudSession.SignedOut -> AuthScreen()

        cloudSession is CloudSession.SignedIn && cloudSession.user.mustSetPassword ->
            AuthScreen(initialMode = AccountViewModel.Mode.SET_PASSWORD)

        cloudSession is CloudSession.SignedIn && localProfileState is ProfileState.Missing ->
            LoadingScreen()

        cloudSession is CloudSession.SignedIn && showOnboarding ->
            OnboardingScreen(
                onFinish = {
                    showOnboarding = false
                    scope.launch { container.profileStore.markOnboardingDone() }
                }
            )

        cloudSession is CloudSession.SignedIn && localProfileState is ProfileState.Ready ->
            MainShell(
                profile = localProfileState.profile,
                user = cloudSession.user,
                onShowOnboarding = { showOnboarding = true }
            )

        else -> LoadingScreen()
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
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                text = "入戏",
                style = MaterialTheme.typography.displaySmall,
                fontWeight = FontWeight.Light,
                letterSpacing = 10.sp,
                color = MaterialTheme.colorScheme.onBackground
            )
            Spacer(Modifier.height(20.dp))
            CircularProgressIndicator(
                color = MaterialTheme.colorScheme.primary,
                strokeWidth = 2.dp
            )
        }
    }
}

@Composable
private fun MainShell(
    profile: LocalProfile,
    user: CloudUser,
    onShowOnboarding: () -> Unit
) {
    val context = LocalContext.current
    val app = context.applicationContext as RuxiApp
    val container = app.container
    val scope = rememberCoroutineScope()

    var baseUrl by remember { mutableStateOf(CloudConfigStore.DEFAULT_BASE_URL) }
    LaunchedEffect(Unit) { baseUrl = container.cloudConfigStore.baseUrl.first() }

    var tab by remember { mutableStateOf(0) }
    var chatRoleId by remember { mutableStateOf<String?>(null) }
    var editorVisible by remember { mutableStateOf(false) }
    var editingId by remember { mutableStateOf<String?>(null) }
    var settingsVisible by remember { mutableStateOf(false) }

    if (settingsVisible) {
        SettingsScreen(profile = profile, onBack = { settingsVisible = false })
        return
    }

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
                    icon = { Icon(Icons.Default.Email, contentDescription = null) },
                    label = { Text("聊天") }
                )
                NavigationBarItem(
                    selected = tab == 1,
                    onClick = { tab = 1 },
                    icon = { Icon(Icons.Default.Face, contentDescription = null) },
                    label = { Text("预设") }
                )
                NavigationBarItem(
                    selected = tab == 2,
                    onClick = { tab = 2 },
                    icon = { Icon(Icons.Default.Person, contentDescription = null) },
                    label = { Text("我的") }
                )
            }
        }
    ) { padding ->
        Box(Modifier.padding(padding)) {
            when (tab) {
                0 -> InboxScreen(
                    onOpen = { chatRoleId = it },
                    onGoRoles = { tab = 1 }
                )
                1 -> RoleListScreen(
                    onOpen = { chatRoleId = it },
                    onEdit = { editingId = it; editorVisible = true },
                    onCreate = { editingId = null; editorVisible = true }
                )
                else -> AccountScreen(
                    profile = profile,
                    user = user,
                    baseUrl = baseUrl,
                    onOpenSettings = { settingsVisible = true },
                    onReplayOnboarding = onShowOnboarding,
                    onLogout = { scope.launch { container.cloudAuthRepository.logout() } }
                )
            }
        }
    }
}
