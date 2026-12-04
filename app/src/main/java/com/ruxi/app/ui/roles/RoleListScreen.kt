package com.ruxi.app.ui.roles

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.ruxi.app.RuxiApp
import com.ruxi.app.data.imports.FieldStatus
import com.ruxi.app.data.imports.ImportDraft
import com.ruxi.app.ui.viewModelFactory
import com.ruxi.core.database.entity.RoleCardEntity

@Composable
fun RoleListScreen(
    onOpen: (String) -> Unit,
    onEdit: (String) -> Unit,
    onCreate: () -> Unit
) {
    val app = LocalContext.current.applicationContext as RuxiApp
    val vm: RoleListViewModel = viewModel(
        factory = viewModelFactory { RoleListViewModel(app.container.roleRepository) }
    )
    val roles by vm.roles.collectAsState()
    val importVm: ImportViewModel = viewModel(
        factory = viewModelFactory {
            ImportViewModel(
                appContext = app.applicationContext,
                importRepository = app.container.importRepository,
                contextManager = app.container.contextManager,
                settingsStore = app.container.agentSettingsStore
            )
        }
    )
    val importLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri -> uri?.let(importVm::load) }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    listOf(Color(0xFF0B0A0F), Color(0xFF17111E), Color(0xFF0B0A0F))
                )
            )
    ) {
        LazyColumn(
            contentPadding = PaddingValues(horizontal = 20.dp, vertical = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            text = "角色",
                            style = MaterialTheme.typography.headlineMedium,
                            fontWeight = FontWeight.Light,
                            letterSpacing = 4.sp,
                            color = MaterialTheme.colorScheme.onBackground
                        )
                        Text(
                            text = "每一张卡，都是一段关系的入口",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    TextButton(onClick = { importLauncher.launch(arrayOf("*/*")) }) {
                        Text("导入")
                    }
                    TextButton(onClick = onCreate) {
                        Text("新建")
                    }
                }
                if (importVm.busy) {
                    Text(
                        text = "正在解析文件…",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.secondary
                    )
                }
                importVm.error?.let {
                    Text(
                        text = it,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.error
                    )
                }
                importVm.notice?.let {
                    Text(
                        text = it,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.secondary
                    )
                }
                Spacer(Modifier.height(8.dp))
            }

            if (roles.isEmpty()) {
                item {
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(22.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                    ) {
                        Column(Modifier.padding(24.dp)) {
                            Text(
                                text = "还没有角色",
                                style = MaterialTheme.typography.titleMedium,
                                color = MaterialTheme.colorScheme.onSurface
                            )
                            Spacer(Modifier.height(8.dp))
                            Text(
                                text = "先写下他是谁、怎么说话、哪里不能碰。",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Spacer(Modifier.height(16.dp))
                            TextButton(onClick = onCreate) { Text("创建第一个角色") }
                        }
                    }
                }
            }

            items(roles, key = { it.id }) { role ->
                RoleRow(role = role, onOpen = onOpen, onEdit = onEdit)
            }
        }
    }

    importVm.draft?.let { draft ->
        ImportReportDialog(
            draft = draft,
            busy = importVm.busy,
            useAi = importVm.useAiExtract,
            onUseAiChange = { importVm.useAiExtract = it },
            onDismiss = importVm::dismiss,
            onConfirm = importVm::confirm
        )
    }
}

@Composable
private fun ImportReportDialog(
    draft: ImportDraft,
    busy: Boolean,
    useAi: Boolean,
    onUseAiChange: (Boolean) -> Unit,
    onDismiss: () -> Unit,
    onConfirm: () -> Unit
) {
    val report = draft.report
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("导入预览") },
        text = {
            Column {
                Text(
                    text = "${report.fileName} · ${report.sourcePlatform}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Spacer(Modifier.height(10.dp))
                Text(
                    text = "完整 ${report.completeCount} · 降级 ${report.degradedCount} · 暂缓 ${report.skippedCount}",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.secondary
                )
                Spacer(Modifier.height(8.dp))
                report.fields.forEach { field ->
                    val color = when (field.status) {
                        FieldStatus.COMPLETE -> MaterialTheme.colorScheme.secondary
                        FieldStatus.DEGRADED -> MaterialTheme.colorScheme.primary
                        FieldStatus.SKIPPED -> MaterialTheme.colorScheme.error
                    }
                    Text(
                        text = "${field.field}：${field.note}",
                        style = MaterialTheme.typography.labelSmall,
                        color = color,
                        lineHeight = 17.sp
                    )
                }
                Spacer(Modifier.height(10.dp))
                Text(
                    text = "预估 ${report.charCount} 字符 · 切片 ${draft.chunks.size} 段 · 本地零 token 解析",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                if (report.needsAiExtract) {
                    Spacer(Modifier.height(8.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(checked = useAi, onCheckedChange = onUseAiChange)
                        Text(
                            text = "让 AI 做一次字段抽取（消耗 1 次额度）",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onConfirm, enabled = !busy) {
                Text(if (busy) "处理中…" else "确认导入")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("取消") }
        }
    )
}

@Composable
private fun RoleRow(
    role: RoleCardEntity,
    onOpen: (String) -> Unit,
    onEdit: (String) -> Unit
) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onOpen(role.id) },
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface.copy(alpha = 0.94f))
    ) {
        Column(Modifier.padding(horizontal = 18.dp, vertical = 16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = role.name,
                    style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.onSurface,
                    modifier = Modifier.weight(1f)
                )
                TextButton(onClick = { onEdit(role.id) }) {
                    Text("编辑")
                }
            }
            if (role.tagline.isNotBlank()) {
                Text(
                    text = role.tagline,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.secondary
                )
                Spacer(Modifier.height(8.dp))
            }
            val preview = role.description.ifBlank { role.personality }
            if (preview.isNotBlank()) {
                Text(
                    text = preview,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }
            if (role.boundaries.isNotBlank()) {
                Spacer(Modifier.height(10.dp))
                Text(
                    text = "底线 · ${role.boundaries}",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.75f),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }
    }
}
