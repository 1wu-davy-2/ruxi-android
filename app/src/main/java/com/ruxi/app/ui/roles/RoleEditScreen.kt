package com.ruxi.app.ui.roles

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.ruxi.app.RuxiApp
import com.ruxi.app.ui.viewModelFactory

@Composable
fun RoleEditScreen(
    roleId: String?,
    onBack: () -> Unit,
    onSaved: () -> Unit
) {
    val app = LocalContext.current.applicationContext as RuxiApp
    val vm: RoleEditViewModel = viewModel(
        key = "role-edit-${roleId ?: "new"}",
        factory = viewModelFactory {
            RoleEditViewModel(app.container.roleRepository, roleId)
        }
    )

    LaunchedEffect(vm.saved) {
        if (vm.saved) onSaved()
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    listOf(Color(0xFF0B0A0F), Color(0xFF17111E), Color(0xFF0B0A0F))
                )
            )
            .safeDrawingPadding()
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            TextButton(onClick = onBack) { Text("返回") }
            Text(
                text = if (roleId.isNullOrBlank()) "新角色" else "编辑角色",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Medium,
                letterSpacing = 2.sp,
                color = MaterialTheme.colorScheme.onBackground,
                modifier = Modifier.weight(1f)
            )
            Button(
                onClick = vm::save,
                shape = RoundedCornerShape(12.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = MaterialTheme.colorScheme.primary,
                    contentColor = MaterialTheme.colorScheme.onPrimary
                )
            ) {
                Text("保存")
            }
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Section("核心")
            Field(
                label = "名字",
                value = vm.name,
                onChange = { vm.name = it },
                placeholder = "沈砚"
            )
            Field(
                label = "一句话",
                value = vm.tagline,
                onChange = { vm.tagline = it },
                placeholder = "话不多，但记得你说过的每句"
            )
            Field(
                label = "人物描述",
                value = vm.description,
                onChange = { vm.description = it },
                placeholder = "年龄、身份、你们的关系、正在发生的事",
                minLines = 3
            )
            Field(
                label = "性格",
                value = vm.personality,
                onChange = { vm.personality = it },
                placeholder = "克制、占有欲强、怕被丢下",
                minLines = 2
            )

            Section("声音")
            Field(
                label = "说话方式",
                value = vm.speechStyle,
                onChange = { vm.speechStyle = it },
                placeholder = "短句，少用感叹号，习惯叫对方「你」",
                minLines = 2
            )
            Field(
                label = "示例对话（最能定语气）",
                value = vm.mesExample,
                onChange = { vm.mesExample = it },
                placeholder = "沈砚：这么晚才来。\n我：路上堵车。\n沈砚：过来。",
                minLines = 4
            )

            Section("边界")
            Field(
                label = "底线（每轮都会注入）",
                value = vm.boundaries,
                onChange = { vm.boundaries = it },
                placeholder = "不替我做决定；不羞辱我的家人",
                minLines = 2
            )
            Field(
                label = "安全词（必填）",
                value = vm.safeword,
                onChange = { vm.safeword = it },
                placeholder = "红灯",
                singleLine = true
            )
            Text(
                text = "说出安全词会立刻停止生成，不发送任何请求。",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.7f)
            )

            if (vm.error != null) {
                Text(
                    text = vm.error!!,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.error
                )
            }

            Spacer(Modifier.height(24.dp))
        }
    }
}

@Composable
private fun Section(title: String) {
    Text(
        text = title,
        style = MaterialTheme.typography.labelMedium,
        letterSpacing = 3.sp,
        color = MaterialTheme.colorScheme.secondary,
        modifier = Modifier.padding(top = 8.dp)
    )
}

@Composable
private fun Field(
    label: String,
    value: String,
    onChange: (String) -> Unit,
    placeholder: String,
    minLines: Int = 1,
    singleLine: Boolean = false
) {
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        label = { Text(label) },
        placeholder = { Text(placeholder) },
        minLines = minLines,
        singleLine = singleLine,
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(14.dp)
    )
}
