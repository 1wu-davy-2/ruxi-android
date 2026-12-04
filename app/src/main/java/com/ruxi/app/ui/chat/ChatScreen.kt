package com.ruxi.app.ui.chat

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.ruxi.app.RuxiApp
import com.ruxi.app.ui.viewModelFactory
import com.ruxi.core.database.entity.MessageEntity
import kotlin.math.roundToInt

@Composable
fun ChatScreen(roleId: String, onBack: () -> Unit) {
    val app = LocalContext.current.applicationContext as RuxiApp
    val container = app.container
    val vm: ChatViewModel = viewModel(
        key = "chat-$roleId",
        factory = viewModelFactory {
            ChatViewModel(
                roleId = roleId,
                roleRepository = container.roleRepository,
                chatRepository = container.chatRepository,
                endpointRepository = container.endpointRepository,
                secretStore = container.secretStore,
                gateway = container.gateway,
                profileStore = container.profileStore,
                syncRepository = container.syncRepository,
                cloudAuthRepository = container.cloudAuthRepository,
                agentRepository = container.agentRepository,
                contextManager = container.contextManager,
                agentSettingsStore = container.agentSettingsStore
            )
        }
    )

    var showClearDialog by remember { mutableStateOf(false) }
    val listState = rememberLazyListState()

    LaunchedEffect(vm.messages.size, vm.streamText) {
        val extra = if (vm.streamText.isNotBlank()) 1 else 0
        val target = vm.messages.size + extra - 1
        if (target >= 0) {
            runCatching { listState.animateScrollToItem(target) }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    listOf(Color(0xFF0B0A0F), Color(0xFF161019), Color(0xFF0B0A0F))
                )
            )
            .safeDrawingPadding()
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 10.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            TextButton(onClick = onBack) { Text("返回") }
            Column(Modifier.weight(1f)) {
                Text(
                    text = vm.role?.name ?: "对话",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Medium,
                    letterSpacing = 2.sp,
                    color = MaterialTheme.colorScheme.onBackground
                )
                vm.role?.tagline?.takeIf { it.isNotBlank() }?.let {
                    Text(
                        text = it,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
            TextButton(onClick = vm::compactNow, enabled = !vm.compacting) { Text("压缩") }
            TextButton(onClick = { showClearDialog = true }) { Text("清空") }
        }

        ContextBar(
            used = vm.contextUsed,
            limit = vm.contextLimit,
            estimateOnly = vm.estimateOnly,
            lastInput = vm.lastInputTokens,
            compactRatio = vm.compactRatio,
            notice = vm.notice
        )

        if (vm.messages.isEmpty() && vm.streamText.isBlank()) {
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .padding(horizontal = 28.dp),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        text = "先说第一句",
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(Modifier.height(8.dp))
                    Text(
                        text = vm.role?.tagline?.ifBlank { "他会记得你说过的每一句。" }
                            ?: "他会记得你说过的每一句。",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.7f)
                    )
                }
            }
        } else {
            LazyColumn(
                state = listState,
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(vm.messages, key = { it.id }) { message ->
                    MessageBubble(message)
                }
                if (vm.streamText.isNotBlank()) {
                    item(key = "streaming") {
                        AssistantBubble(text = vm.streamText + "▍")
                    }
                }
            }
        }

        vm.error?.let { message ->
            Text(
                text = message,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier.padding(horizontal = 20.dp, vertical = 4.dp)
            )
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            TextButton(onClick = { vm.quoteEnabled = !vm.quoteEnabled }) {
                Text(if (vm.quoteEnabled) "引用 开" else "引用 关")
            }
            Spacer(Modifier.width(4.dp))
            OutlinedTextField(
                value = vm.input,
                onValueChange = { vm.input = it },
                placeholder = { Text("说点什么…") },
                maxLines = 4,
                modifier = Modifier.weight(1f),
                shape = RoundedCornerShape(18.dp),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Text)
            )
            Spacer(Modifier.width(8.dp))
            if (vm.streaming) {
                Button(
                    onClick = vm::stop,
                    shape = RoundedCornerShape(16.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.surfaceVariant,
                        contentColor = MaterialTheme.colorScheme.onSurface
                    )
                ) {
                    Text("停下")
                }
            } else {
                Button(
                    onClick = vm::send,
                    enabled = vm.input.isNotBlank(),
                    shape = RoundedCornerShape(16.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.primary,
                        contentColor = MaterialTheme.colorScheme.onPrimary
                    )
                ) {
                    Text("发送")
                }
            }
        }
        Spacer(Modifier.height(6.dp))
    }

    if (vm.safetyTriggered) {
        AlertDialog(
            onDismissRequest = vm::dismissSafety,
            title = { Text("已停止") },
            text = { Text("你说了安全词。这次什么都没有发送，也不会留下记录。") },
            confirmButton = {
                TextButton(onClick = vm::dismissSafety) { Text("我明白了") }
            }
        )
    }

    if (vm.compactDialog) {
        AlertDialog(
            onDismissRequest = vm::dismissCompact,
            title = { Text("是否压缩上下文？") },
            text = {
                Text(
                    "上下文使用已达到设定阈值。压缩会把较早的对话压成一份纪要，" +
                        "旧消息仍保留在本机，只在本轮起不再发送给模型。"
                )
            },
            confirmButton = {
                TextButton(onClick = vm::compactNow) { Text("立即压缩") }
            },
            dismissButton = {
                TextButton(onClick = vm::dismissCompact) { Text("暂不处理") }
            }
        )
    }

    if (showClearDialog) {
        AlertDialog(
            onDismissRequest = { showClearDialog = false },
            title = { Text("清空这段对话？") },
            text = { Text("本机记录会被删除，无法恢复。") },
            confirmButton = {
                TextButton(onClick = {
                    showClearDialog = false
                    vm.clear()
                }) { Text("清空") }
            },
            dismissButton = {
                TextButton(onClick = { showClearDialog = false }) { Text("取消") }
            }
        )
    }
}

@Composable
private fun ContextBar(
    used: Int,
    limit: Int,
    estimateOnly: Boolean,
    lastInput: Int,
    compactRatio: Float,
    notice: String?
) {
    val pct = if (limit > 0) (used.toFloat() / limit).coerceIn(0f, 1f) else 0f
    val percent = (pct * 100).roundToInt()
    val warn = pct >= compactRatio
    val barColor = if (warn) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary
    val fmtTokens: (Int) -> String = { "%,d".format(it) }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 4.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                text = "ctx ${if (estimateOnly) "~" else ""}$percent%",
                style = MaterialTheme.typography.labelSmall,
                color = if (warn) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.secondary
            )
            Spacer(Modifier.weight(1f))
            Text(
                text = "${fmtTokens(used)} / ${fmtTokens(limit)} tokens",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
        Spacer(Modifier.height(4.dp))
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(4.dp)
                .background(MaterialTheme.colorScheme.surfaceVariant, RoundedCornerShape(2.dp))
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(pct)
                    .height(4.dp)
                    .background(barColor, RoundedCornerShape(2.dp))
            )
        }
        Spacer(Modifier.height(4.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                text = "本轮 ${fmtTokens(lastInput)} tokens · 压缩阈值 ${(compactRatio * 100).roundToInt()}%",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.75f)
            )
            Spacer(Modifier.weight(1f))
            if (warn) {
                Text(
                    text = "接近阈值",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.error
                )
            }
        }
        notice?.let {
            Spacer(Modifier.height(4.dp))
            Text(
                text = it,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.secondary
            )
        }
    }
}

@Composable
private fun MessageBubble(message: MessageEntity) {
    if (message.role == "user") {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.End
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(0.82f)
                    .background(
                        MaterialTheme.colorScheme.primary.copy(alpha = 0.16f),
                        RoundedCornerShape(topStart = 18.dp, topEnd = 6.dp, bottomEnd = 18.dp, bottomStart = 18.dp)
                    )
                    .padding(horizontal = 14.dp, vertical = 10.dp)
            ) {
                Text(
                    text = message.content,
                    style = MaterialTheme.typography.bodyMedium,
                    lineHeight = 23.sp,
                    color = MaterialTheme.colorScheme.onSurface
                )
            }
        }
    } else {
        AssistantBubble(text = message.content)
    }
}

@Composable
private fun AssistantBubble(text: String) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.Start
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth(0.88f)
                .background(
                    MaterialTheme.colorScheme.surface.copy(alpha = 0.92f),
                    RoundedCornerShape(topStart = 6.dp, topEnd = 18.dp, bottomEnd = 18.dp, bottomStart = 18.dp)
                )
                .padding(horizontal = 14.dp, vertical = 12.dp)
        ) {
            Text(
                text = text,
                style = MaterialTheme.typography.bodyMedium,
                lineHeight = 24.sp,
                color = MaterialTheme.colorScheme.onSurface
            )
        }
    }
}
