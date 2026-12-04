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
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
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
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.ruxi.app.RuxiApp
import com.ruxi.app.ui.viewModelFactory

@Composable
fun AuthScreen(initialMode: AccountViewModel.Mode = AccountViewModel.Mode.LOGIN) {
    val app = LocalContext.current.applicationContext as RuxiApp
    val vm: AccountViewModel = viewModel(
        factory = viewModelFactory {
            AccountViewModel(
                repository = app.container.cloudAuthRepository,
                configStore = app.container.cloudConfigStore
            )
        }
    )
    LaunchedEffect(initialMode) {
        if (vm.mode != initialMode) vm.switchMode(initialMode)
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    listOf(Color(0xFF0B0A0F), Color(0xFF1C1220), Color(0xFF0B0A0F))
                )
            )
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .safeDrawingPadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 22.dp, vertical = 36.dp)
        ) {
            Text(
                text = "入戏",
                style = MaterialTheme.typography.displayMedium,
                fontWeight = FontWeight.Light,
                letterSpacing = 12.sp,
                color = MaterialTheme.colorScheme.onBackground
            )
            Spacer(Modifier.height(6.dp))
            Text(
                text = if (initialMode == AccountViewModel.Mode.SET_PASSWORD)
                    "请先设置登录密码，之后即可正常使用"
                else "登录云端账号，解锁会话同步与换机恢复",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Spacer(Modifier.height(26.dp))

            if (vm.ageRejected) {
                RejectedCard(onBack = vm::backToLogin)
            } else {
                AuthCard(vm = vm)
            }

            Spacer(Modifier.height(18.dp))
            Text(
                text = "本应用仅面向年满 18 周岁的用户。验证码由云端通过邮件发送。",
                style = MaterialTheme.typography.labelSmall,
                lineHeight = 16.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.65f)
            )
        }
    }

    if (vm.ageDialog) {
        AlertDialog(
            onDismissRequest = { vm.rejectAdult() },
            title = { Text("确认是否已成年？") },
            text = {
                Text(
                    "入戏仅面向年满 18 周岁的用户。\n" +
                        "确认后才会进入注册流程，未成年无法创建账号。"
                )
            },
            confirmButton = { TextButton(onClick = vm::confirmAdult) { Text("是，我已成年") } },
            dismissButton = { TextButton(onClick = vm::rejectAdult) { Text("否，我未满 18 岁") } }
        )
    }
}

@Composable
private fun RejectedCard(onBack: () -> Unit) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(22.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surface.copy(alpha = 0.94f)
        )
    ) {
        Column(Modifier.padding(24.dp)) {
            Text(
                text = "很抱歉",
                style = MaterialTheme.typography.headlineSmall,
                color = MaterialTheme.colorScheme.onSurface
            )
            Spacer(Modifier.height(12.dp))
            Text(
                text = "本应用仅面向年满 18 周岁的用户，无法为你创建账号。",
                style = MaterialTheme.typography.bodyMedium,
                lineHeight = 22.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Spacer(Modifier.height(20.dp))
            Button(
                onClick = onBack,
                modifier = Modifier.fillMaxWidth().height(48.dp),
                shape = RoundedCornerShape(14.dp)
            ) { Text("返回登录") }
        }
    }
}

@Composable
private fun AuthCard(vm: AccountViewModel) {
    val mode = vm.mode
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(22.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surface.copy(alpha = 0.94f)
        )
    ) {
        Column(Modifier.padding(20.dp)) {
            if (mode != AccountViewModel.Mode.SET_PASSWORD) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    FilterChip(
                        selected = mode == AccountViewModel.Mode.LOGIN || mode == AccountViewModel.Mode.CODE_LOGIN,
                        onClick = { vm.switchMode(AccountViewModel.Mode.LOGIN) },
                        label = { Text("登录") },
                        shape = RoundedCornerShape(12.dp),
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.22f),
                            selectedLabelColor = MaterialTheme.colorScheme.primary
                        )
                    )
                    FilterChip(
                        selected = mode == AccountViewModel.Mode.REGISTER || mode == AccountViewModel.Mode.FORGOT,
                        onClick = vm::openRegister,
                        label = { Text("注册") },
                        shape = RoundedCornerShape(12.dp),
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = MaterialTheme.colorScheme.secondary.copy(alpha = 0.20f),
                            selectedLabelColor = MaterialTheme.colorScheme.secondary
                        )
                    )
                }
                Spacer(Modifier.height(18.dp))
            }

            when (mode) {
                AccountViewModel.Mode.LOGIN -> LoginFields(vm)
                AccountViewModel.Mode.CODE_LOGIN -> CodeLoginFields(vm)
                AccountViewModel.Mode.REGISTER -> RegisterFields(vm)
                AccountViewModel.Mode.FORGOT -> ForgotFields(vm)
                AccountViewModel.Mode.SET_PASSWORD -> SetPasswordFields(vm)
            }

            vm.notice?.let {
                Spacer(Modifier.height(10.dp))
                Text(it, style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.secondary)
            }
            vm.error?.let {
                Spacer(Modifier.height(10.dp))
                Text(it, style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.error)
            }
        }
    }
}

@Composable
private fun LoginFields(vm: AccountViewModel) {
    Field(vm.identifier, { vm.identifier = it }, "邮箱或手机号", "you@example.com / 13800000000")
    Spacer(Modifier.height(12.dp))
    PasswordField(
        label = "密码",
        value = vm.password,
        onChange = { vm.password = it },
        visible = vm.passwordVisible,
        onToggle = { vm.passwordVisible = !vm.passwordVisible }
    )
    Spacer(Modifier.height(6.dp))
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
        TextButton(onClick = { vm.switchMode(AccountViewModel.Mode.FORGOT) }) { Text("忘记密码？") }
    }
    Spacer(Modifier.height(8.dp))
    PrimaryButton(text = if (vm.submitting) "请稍候…" else "登录", enabled = !vm.submitting, vm::submit)
    TextButton(onClick = { vm.switchMode(AccountViewModel.Mode.CODE_LOGIN) }) {
        Text("用验证码登录")
    }
}

@Composable
private fun CodeLoginFields(vm: AccountViewModel) {
    Field(vm.identifier, { vm.identifier = it }, "邮箱", "you@example.com", KeyboardType.Email)
    Spacer(Modifier.height(12.dp))
    CodeField(vm)
    Spacer(Modifier.height(18.dp))
    PrimaryButton(text = if (vm.submitting) "请稍候…" else "验证码登录", enabled = !vm.submitting, vm::submit)
    TextButton(onClick = { vm.switchMode(AccountViewModel.Mode.LOGIN) }) { Text("返回密码登录") }
}

@Composable
private fun RegisterFields(vm: AccountViewModel) {
    Field(vm.email, { vm.email = it }, "邮箱", "you@example.com", KeyboardType.Email)
    Spacer(Modifier.height(12.dp))
    CodeField(vm)
    Spacer(Modifier.height(12.dp))
    Field(vm.nickname, { vm.nickname = it }, "昵称", "你想被怎么称呼")
    Spacer(Modifier.height(12.dp))
    Field(vm.phone, { vm.phone = it }, "手机号", "13800000000", KeyboardType.Phone)
    Spacer(Modifier.height(12.dp))
    PasswordField("密码", vm.password, { vm.password = it }, vm.passwordVisible,
        onToggle = { vm.passwordVisible = !vm.passwordVisible })
    Spacer(Modifier.height(12.dp))
    PasswordField("确认密码", vm.confirmPassword, { vm.confirmPassword = it }, vm.passwordVisible,
        onToggle = { vm.passwordVisible = !vm.passwordVisible })
    Spacer(Modifier.height(18.dp))
    PrimaryButton(text = if (vm.submitting) "请稍候…" else "注册", enabled = !vm.submitting, vm::submit)
    TextButton(onClick = vm::backToLogin) { Text("已有账号？返回登录") }
}

@Composable
private fun ForgotFields(vm: AccountViewModel) {
    Text("通过注册邮箱验证码重设密码", style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant)
    Spacer(Modifier.height(12.dp))
    Field(vm.email, { vm.email = it }, "注册邮箱", "you@example.com", KeyboardType.Email)
    Spacer(Modifier.height(12.dp))
    CodeField(vm)
    Spacer(Modifier.height(12.dp))
    PasswordField("新密码", vm.password, { vm.password = it }, vm.passwordVisible,
        onToggle = { vm.passwordVisible = !vm.passwordVisible })
    Spacer(Modifier.height(12.dp))
    PasswordField("确认新密码", vm.confirmPassword, { vm.confirmPassword = it }, vm.passwordVisible,
        onToggle = { vm.passwordVisible = !vm.passwordVisible })
    Spacer(Modifier.height(18.dp))
    PrimaryButton(text = if (vm.submitting) "请稍候…" else "重设密码并登录", enabled = !vm.submitting, vm::submit)
    TextButton(onClick = vm::backToLogin) { Text("返回登录") }
}

@Composable
private fun SetPasswordFields(vm: AccountViewModel) {
    Text("你用验证码登录了旧账号，请先设置密码", style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant)
    Spacer(Modifier.height(12.dp))
    PasswordField("新密码", vm.password, { vm.password = it }, vm.passwordVisible,
        onToggle = { vm.passwordVisible = !vm.passwordVisible })
    Spacer(Modifier.height(12.dp))
    PasswordField("确认新密码", vm.confirmPassword, { vm.confirmPassword = it }, vm.passwordVisible,
        onToggle = { vm.passwordVisible = !vm.passwordVisible })
    Spacer(Modifier.height(18.dp))
    PrimaryButton(text = if (vm.submitting) "请稍候…" else "设置密码并继续", enabled = !vm.submitting, vm::submit)
    TextButton(onClick = vm::logout) { Text("退出登录") }
}

@Composable
private fun CodeField(vm: AccountViewModel) {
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
            enabled = vm.seconds == 0 && !vm.sending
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
}

@Composable
private fun Field(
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

@Composable
private fun PasswordField(
    label: String,
    value: String,
    onChange: (String) -> Unit,
    visible: Boolean,
    onToggle: () -> Unit
) {
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        label = { Text(label) },
        placeholder = { Text("8–20 位，含字母和数字") },
        singleLine = true,
        visualTransformation = if (visible) VisualTransformation.None else PasswordVisualTransformation(),
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
        trailingIcon = {
            TextButton(onClick = onToggle) { Text(if (visible) "隐藏" else "显示") }
        },
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(14.dp)
    )
}

@Composable
private fun PrimaryButton(text: String, enabled: Boolean, onClick: () -> Unit) {
    Button(
        onClick = onClick,
        enabled = enabled,
        modifier = Modifier.fillMaxWidth().height(50.dp),
        shape = RoundedCornerShape(16.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = MaterialTheme.colorScheme.primary,
            contentColor = MaterialTheme.colorScheme.onPrimary
        )
    ) { Text(text) }
}
