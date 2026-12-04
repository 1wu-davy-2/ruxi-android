package com.ruxi.app.ui.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import com.ruxi.app.agent.AgentConfig
import com.ruxi.app.agent.AgentSettingsStore
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.ruxi.app.RuxiApp
import com.ruxi.app.data.LocalProfile
import com.ruxi.app.ui.viewModelFactory
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

@Composable
fun SettingsScreen(profile: LocalProfile, onBack: (() -> Unit)? = null) {
    val app = LocalContext.current.applicationContext as RuxiApp
    val container = app.container
    val vm: SettingsViewModel = viewModel(
        factory = viewModelFactory {
            SettingsViewModel(container.endpointRepository, container.secretStore, container.gateway, container.cloudAuthRepository)
        }
    )
    val scope = rememberCoroutineScope()
    var showResetDialog by remember { mutableStateOf(false) }
    var cloudBase by remember { mutableStateOf("") }
    var cloudSaved by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        cloudBase = container.cloudConfigStore.baseUrl.first()
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    listOf(Color(0xFF0B0A0F), Color(0xFF17111E), Color(0xFF0B0A0F))
                )
            )
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 24.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (onBack != null) {
                    TextButton(onClick = onBack) { Text("返回") }
                }
                Text(
                    text = "设置",
                    style = MaterialTheme.typography.headlineMedium,
                    fontWeight = FontWeight.Light,
                    letterSpacing = 4.sp,
                    color = MaterialTheme.colorScheme.onBackground,
                    modifier = Modifier.weight(1f)
                )
            }
            Spacer(Modifier.height(6.dp))
            Text(
                text = "换地址、换模型都不用重新打包。",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            Spacer(Modifier.height(20.dp))
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(22.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface.copy(alpha = 0.94f))
            ) {
                Column(Modifier.padding(20.dp)) {
                    Text("中转站", style = MaterialTheme.typography.titleMedium)
                    Spacer(Modifier.height(14.dp))
                    OutlinedTextField(
                        value = vm.baseUrl,
                        onValueChange = { vm.baseUrl = it },
                        label = { Text("Base URL") },
                        placeholder = { Text("https://api.deepseek.com/v1") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(14.dp)
                    )
                    Spacer(Modifier.height(12.dp))
                    OutlinedTextField(
                        value = vm.model,
                        onValueChange = { vm.model = it },
                        label = { Text("模型名") },
                        placeholder = { Text("deepseek-flash") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(14.dp)
                    )
                    Spacer(Modifier.height(12.dp))
                    OutlinedTextField(
                        value = vm.apiKey,
                        onValueChange = { vm.apiKey = it },
                        label = {
                            Text(if (vm.hasStoredKey) "API Key（已保存，留空不修改）" else "API Key")
                        },
                        placeholder = { Text("sk-…") },
                        singleLine = true,
                        visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(14.dp)
                    )
                    Spacer(Modifier.height(16.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Button(
                            onClick = vm::saveAndTest,
                            enabled = !vm.isBusy,
                            shape = RoundedCornerShape(14.dp),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = MaterialTheme.colorScheme.primary,
                                contentColor = MaterialTheme.colorScheme.onPrimary
                            )
                        ) {
                            Text(if (vm.isBusy) "连接中…" else "保存并测试")
                        }
                        Spacer(Modifier.width(10.dp))
                        if (vm.isBusy) {
                            OutlinedButton(onClick = vm::stop, shape = RoundedCornerShape(14.dp)) {
                                Text("停止")
                            }
                        } else {
                            TextButton(onClick = vm::save) { Text("仅保存") }
                        }
                    }
                    Spacer(Modifier.height(12.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            Modifier
                                .size(7.dp)
                                .clip(CircleShape)
                                .background(
                                    if (vm.isBusy) MaterialTheme.colorScheme.primary
                                    else MaterialTheme.colorScheme.outline
                                )
                        )
                        Spacer(Modifier.width(8.dp))
                        Text(
                            text = vm.status,
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    if (vm.hasStoredKey) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            TextButton(onClick = vm::uploadKey) { Text("上传密钥到云端") }
                            TextButton(onClick = vm::forgetKey) { Text("清除本机密钥") }
                        }
                        if (vm.cloudUploadStatus.isNotBlank()) {
                            Text(
                                text = vm.cloudUploadStatus,
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.secondary
                            )
                        }
                    }
                }
            }

            Spacer(Modifier.height(14.dp))
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(22.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface.copy(alpha = 0.94f))
            ) {
                Column(Modifier.padding(20.dp)) {
                    Text("云端服务", style = MaterialTheme.typography.titleMedium)
                    Spacer(Modifier.height(6.dp))
                    Text(
                        text = "账号注册、登录与封禁状态都走这个地址。",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(Modifier.height(12.dp))
                    OutlinedTextField(
                        value = cloudBase,
                        onValueChange = { cloudBase = it; cloudSaved = false },
                        label = { Text("服务地址") },
                        placeholder = { Text("http://101.43.75.72:8000") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(14.dp)
                    )
                    Spacer(Modifier.height(10.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        TextButton(onClick = {
                            scope.launch {
                                container.cloudConfigStore.save(cloudBase)
                                cloudBase = container.cloudConfigStore.baseUrl.first()
                                cloudSaved = true
                            }
                        }) { Text("保存地址") }
                        if (cloudSaved) {
                            Text(
                                text = "已保存，账号页会立即使用新地址",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.secondary
                            )
                        }
                    }
                }
            }

            Spacer(Modifier.height(14.dp))
            AgentContextCard(container.agentSettingsStore)

            Spacer(Modifier.height(14.dp))
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(22.dp),
                colors = CardDefaults.cardColors(containerColor = Color(0xFF0F0C14))
            ) {
                Column(Modifier.padding(20.dp)) {
                    Text(
                        text = "连通性自检",
                        style = MaterialTheme.typography.labelMedium,
                        letterSpacing = 2.sp,
                        color = MaterialTheme.colorScheme.secondary
                    )
                    Spacer(Modifier.height(10.dp))
                    Text(
                        text = vm.output.ifBlank { "等待测试…" },
                        style = MaterialTheme.typography.bodySmall,
                        fontFamily = FontFamily.Monospace,
                        lineHeight = 20.sp,
                        color = if (vm.output.isBlank()) {
                            MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.6f)
                        } else {
                            MaterialTheme.colorScheme.onSurface
                        }
                    )
                }
            }

            Spacer(Modifier.height(14.dp))
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(22.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface.copy(alpha = 0.94f))
            ) {
                Column(Modifier.padding(20.dp)) {
                    Text("本机资料", style = MaterialTheme.typography.titleMedium)
                    Spacer(Modifier.height(10.dp))
                    Text(
                        text = "${profile.nickname} · ${genderLabel(profile.gender)} · " +
                            profile.birthDate.ifBlank { "已成年（未记录生日）" },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(Modifier.height(6.dp))
                    Text(
                        text = "资料只保存在本机，用于角色称呼与年龄门禁。",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.7f)
                    )
                    Spacer(Modifier.height(8.dp))
                    TextButton(onClick = { showResetDialog = true }) { Text("恢复为账号昵称") }
                }
            }

            Spacer(Modifier.height(18.dp))
            Text(
                text = "API Key 由 AndroidKeyStore 加密后存入本机，不写日志、不进系统备份。\n" +
                    "本版为本地优先：对话记录保存在设备数据库中。",
                style = MaterialTheme.typography.labelSmall,
                lineHeight = 18.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.7f)
            )
            Spacer(Modifier.height(24.dp))
        }
    }

    if (showResetDialog) {
        AlertDialog(
            onDismissRequest = { showResetDialog = false },
            title = { Text("恢复为账号昵称？") },
            text = { Text("会用云端账号昵称重建本机资料，本地角色与对话不会被删除。") },
            confirmButton = {
                TextButton(onClick = {
                    showResetDialog = false
                    scope.launch { container.profileStore.clear() }
                }) { Text("继续") }
            },
            dismissButton = {
                TextButton(onClick = { showResetDialog = false }) { Text("取消") }
            }
        )
    }
}

@Composable
private fun AgentContextCard(store: AgentSettingsStore) {
    val config by store.config.collectAsState(initial = AgentConfig())
    var limitText by remember(config.contextLimit) { mutableStateOf(config.contextLimit.toString()) }
    var ratio by remember(config.compactRatio) { mutableStateOf(config.compactRatio) }
    var auto by remember(config.autoCompact) { mutableStateOf(config.autoCompact) }
    var saved by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(22.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface.copy(alpha = 0.94f))
    ) {
        Column(Modifier.padding(20.dp)) {
            Text("上下文与压缩", style = MaterialTheme.typography.titleMedium)
            Spacer(Modifier.height(6.dp))
            Text(
                text = "所有预制默认 1M 上下文窗口；达到阈值时压缩较早对话，旧消息仍留在本机。",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Spacer(Modifier.height(12.dp))
            OutlinedTextField(
                value = limitText,
                onValueChange = { limitText = it; saved = false },
                label = { Text("上下文窗口（token）") },
                placeholder = { Text("1000000") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp)
            )
            Spacer(Modifier.height(12.dp))
            Text(
                text = "压缩阈值 ${(ratio * 100).roundToInt()}%（默认 50%）",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Slider(
                value = ratio,
                onValueChange = { ratio = it; saved = false },
                valueRange = 0.2f..0.95f
            )
            Row(verticalAlignment = Alignment.CenterVertically) {
                Checkbox(checked = auto, onCheckedChange = { auto = it; saved = false })
                Text(
                    text = "达到阈值自动压缩（关闭则弹窗询问）",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurface
                )
            }
            Spacer(Modifier.height(8.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Button(
                    onClick = {
                        scope.launch {
                            val parsed = limitText.filter { it.isDigit() }.toIntOrNull()
                            store.save(
                                AgentConfig(
                                    contextLimit = parsed ?: config.contextLimit,
                                    compactRatio = ratio,
                                    autoCompact = auto
                                )
                            )
                            saved = true
                        }
                    },
                    shape = RoundedCornerShape(14.dp)
                ) { Text("保存") }
                if (saved) {
                    Spacer(Modifier.width(12.dp))
                    Text(
                        text = "已保存",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.secondary
                    )
                }
            }
        }
    }
}

private fun genderLabel(value: String): String = when (value) {
    "MALE" -> "男"
    "FEMALE" -> "女"
    else -> "其他"
}
