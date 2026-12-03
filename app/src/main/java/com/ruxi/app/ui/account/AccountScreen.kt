package com.ruxi.app.ui.account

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
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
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
import com.ruxi.app.data.cloud.CloudSession
import com.ruxi.app.data.cloud.CloudUser
import com.ruxi.app.ui.viewModelFactory

@Composable
fun AccountScreen(profile: LocalProfile, onOpenSettings: () -> Unit = {}) {
    val app = LocalContext.current.applicationContext as RuxiApp
    val vm: AccountViewModel = viewModel(
        key = "account-${profile.nickname}",
        factory = viewModelFactory {
            AccountViewModel(
                repository = app.container.cloudAuthRepository,
                configStore = app.container.cloudConfigStore,
                profile = profile
            )
        }
    )
    val session by vm.session.collectAsState()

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
            Text(
                text = "账号",
                style = MaterialTheme.typography.headlineMedium,
                fontWeight = FontWeight.Light,
                letterSpacing = 4.sp,
                color = MaterialTheme.colorScheme.onBackground
            )
            Spacer(Modifier.height(6.dp))
            Text(
                text = "云端账号用于换机与账号状态同步；不登录也能本地使用。",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            Spacer(Modifier.height(20.dp))
            when (val current = session) {
                is CloudSession.SignedIn -> SignedInCard(
                    user = current.user,
                    onLogout = vm::logout
                )
                CloudSession.Loading -> Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(22.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                ) {
                    Text(
                        text = "正在恢复云端会话…",
                        modifier = Modifier.padding(20.dp),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                CloudSession.SignedOut -> AuthCard(vm)
            }

            Spacer(Modifier.height(16.dp))
            Text(
                text = "服务地址 ${vm.baseUrl}",
                style = MaterialTheme.typography.labelSmall,
                fontFamily = FontFamily.Monospace,
                color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.6f)
            )
            Spacer(Modifier.height(6.dp))
            Text(
                text = "验证码由云端通过邮件发送；注册前服务端会再次校验 18+。",
                style = MaterialTheme.typography.labelSmall,
                lineHeight = 17.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.6f)
            )
            Spacer(Modifier.height(12.dp))
            OutlinedButton(
                onClick = onOpenSettings,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp)
            ) { Text("中转站与云端设置") }
            Spacer(Modifier.height(24.dp))
        }
    }
}

@Composable
private fun AuthCard(vm: AccountViewModel) {
    val isRegister = vm.mode == "REGISTER"

    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(22.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surface.copy(alpha = 0.94f)
        )
    ) {
        Column(Modifier.padding(20.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                FilterChip(
                    selected = !isRegister,
                    onClick = { vm.switchMode("LOGIN") },
                    label = { Text("登录") },
                    shape = RoundedCornerShape(12.dp),
                    colors = FilterChipDefaults.filterChipColors(
                        selectedContainerColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.22f),
                        selectedLabelColor = MaterialTheme.colorScheme.primary
                    )
                )
                FilterChip(
                    selected = isRegister,
                    onClick = { vm.switchMode("REGISTER") },
                    label = { Text("注册") },
                    shape = RoundedCornerShape(12.dp),
                    colors = FilterChipDefaults.filterChipColors(
                        selectedContainerColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.22f),
                        selectedLabelColor = MaterialTheme.colorScheme.primary
                    )
                )
            }

            Spacer(Modifier.height(16.dp))
            if (isRegister) {
                AccountField(
                    value = vm.username,
                    onChange = { vm.username = it },
                    label = "用户名",
                    placeholder = "阿砚"
                )
                Spacer(Modifier.height(12.dp))
                AccountField(
                    value = vm.phone,
                    onChange = { vm.phone = it },
                    label = "手机号",
                    placeholder = "13800000000",
                    keyboardType = KeyboardType.Phone
                )
                Spacer(Modifier.height(12.dp))
            }

            AccountField(
                value = vm.email,
                onChange = { vm.email = it },
                label = "邮箱",
                placeholder = "you@example.com",
                keyboardType = KeyboardType.Email
            )

            if (isRegister) {
                Spacer(Modifier.height(12.dp))
                Text(
                    text = "性别",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    listOf("MALE" to "男", "FEMALE" to "女", "OTHER" to "其他").forEach { (value, label) ->
                        FilterChip(
                            selected = vm.gender == value,
                            onClick = { vm.gender = value },
                            label = { Text(label) },
                            shape = RoundedCornerShape(12.dp),
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = MaterialTheme.colorScheme.secondary.copy(alpha = 0.20f),
                                selectedLabelColor = MaterialTheme.colorScheme.secondary
                            )
                        )
                    }
                }
                Spacer(Modifier.height(12.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(
                        checked = vm.adultConfirmed,
                        onCheckedChange = { vm.adultConfirmed = it }
                    )
                    Text(
                        text = "我已确认自己年满 18 周岁",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                }
            }

            Spacer(Modifier.height(12.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.weight(1f)) {
                    OutlinedTextField(
                        value = vm.code,
                        onValueChange = { input -> vm.code = input.filter { it.isDigit() }.take(6) },
                        label = { Text("验证码") },
                        placeholder = { Text("6 位数字") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(14.dp)
                    )
                }
                Spacer(Modifier.width(8.dp))
                TextButton(
                    onClick = vm::sendCode,
                    enabled = vm.seconds == 0 && !vm.sending && (!isRegister || vm.adultConfirmed)
                ) {
                    Text(
                        when {
                            vm.sending -> "发送中…"
                            vm.seconds > 0 -> "重发 ${vm.seconds}s"
                            else -> "获取验证码"
                        }
                    )
                }
            }

            vm.notice?.let {
                Spacer(Modifier.height(10.dp))
                Text(
                    text = it,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.secondary
                )
            }
            vm.error?.let {
                Spacer(Modifier.height(10.dp))
                Text(
                    text = it,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.error
                )
            }

            Spacer(Modifier.height(18.dp))
            Button(
                onClick = vm::submit,
                enabled = !vm.submitting,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(50.dp),
                shape = RoundedCornerShape(16.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = MaterialTheme.colorScheme.primary,
                    contentColor = MaterialTheme.colorScheme.onPrimary
                )
            ) {
                Text(if (vm.submitting) "请稍候…" else if (isRegister) "注册并登录" else "登录")
            }
        }
    }
}

@Composable
private fun SignedInCard(user: CloudUser, onLogout: () -> Unit) {
    val banned = user.status == "BANNED"

    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(22.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surface.copy(alpha = 0.94f)
        )
    ) {
        Column(Modifier.padding(20.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier
                        .size(52.dp)
                        .clip(CircleShape)
                        .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.18f)),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = user.username.take(1).ifBlank { "入" },
                        style = MaterialTheme.typography.titleLarge,
                        color = MaterialTheme.colorScheme.primary
                    )
                }
                Spacer(Modifier.width(14.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        text = user.username,
                        style = MaterialTheme.typography.titleLarge,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                    Text(
                        text = if (banned) "已封禁" else "云端已登录",
                        style = MaterialTheme.typography.labelSmall,
                        color = if (banned) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.secondary
                    )
                }
            }

            if (banned) {
                Spacer(Modifier.height(14.dp))
                Text(
                    text = "账号已被封禁，聊天数据仍保留在本机。",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.error
                )
            }

            Spacer(Modifier.height(16.dp))
            InfoRow("邮箱", user.email)
            InfoRow("手机号", user.phone.ifBlank { "未填写" })
            InfoRow("生日", user.birthDate)
            InfoRow("性别", genderLabel(user.gender))

            Spacer(Modifier.height(18.dp))
            OutlinedButton(
                onClick = onLogout,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp)
            ) {
                Text("退出登录")
            }
        }
    }
}

@Composable
private fun InfoRow(label: String, value: String) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 6.dp)
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.width(72.dp)
        )
        Text(
            text = value,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurface
        )
    }
}

@Composable
private fun AccountField(
    value: String,
    onChange: (String) -> Unit,
    label: String,
    placeholder: String,
    keyboardType: KeyboardType = KeyboardType.Text
) {
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        label = { Text(label) },
        placeholder = { Text(placeholder) },
        singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = keyboardType),
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(14.dp)
    )
}

private fun genderLabel(value: String): String = when (value) {
    "MALE" -> "男"
    "FEMALE" -> "女"
    else -> "其他"
}
