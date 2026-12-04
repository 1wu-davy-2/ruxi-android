package com.ruxi.app.ui.account

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.ruxi.app.data.cloud.CloudAuthRepository
import com.ruxi.app.data.cloud.CloudConfigStore
import com.ruxi.app.data.cloud.CloudException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

class AccountViewModel(
    private val repository: CloudAuthRepository,
    private val configStore: CloudConfigStore
) : ViewModel() {

    enum class Mode { LOGIN, CODE_LOGIN, REGISTER, FORGOT, SET_PASSWORD }

    val session = repository.session

    var baseUrl by mutableStateOf(CloudConfigStore.DEFAULT_BASE_URL)
        private set

    var mode by mutableStateOf(Mode.LOGIN)
        private set

    // 登录
    var identifier by mutableStateOf("")
    var password by mutableStateOf("")
    var confirmPassword by mutableStateOf("")
    var passwordVisible by mutableStateOf(false)

    // 注册 / 找回
    var email by mutableStateOf("")
    var code by mutableStateOf("")
    var nickname by mutableStateOf("")
    var phone by mutableStateOf("")

    // 成年门禁
    var ageDialog by mutableStateOf(false)
        private set
    var ageRejected by mutableStateOf(false)
        private set
    var adultConfirmed by mutableStateOf(false)
        private set

    var seconds by mutableIntStateOf(0)
        private set
    var sending by mutableStateOf(false)
        private set
    var submitting by mutableStateOf(false)
        private set
    var error by mutableStateOf<String?>(null)
        private set
    var notice by mutableStateOf<String?>(null)
        private set

    private var timer: Job? = null

    init {
        viewModelScope.launch { baseUrl = configStore.baseUrl.first() }
    }

    fun switchMode(next: Mode) {
        if (mode == next) return
        mode = next
        error = null
        notice = null
        password = ""
        confirmPassword = ""
        code = ""
        passwordVisible = false
    }

    fun openRegister() {
        error = null
        notice = null
        ageRejected = false
        ageDialog = true
    }

    fun confirmAdult() {
        ageDialog = false
        ageRejected = false
        adultConfirmed = true
        mode = Mode.REGISTER
        error = null
    }

    fun rejectAdult() {
        ageDialog = false
        adultConfirmed = false
        ageRejected = true
        error = null
    }

    fun backToLogin() {
        ageDialog = false
        ageRejected = false
        switchMode(Mode.LOGIN)
    }

    fun sendCode() {
        val purpose = when (mode) {
            Mode.REGISTER -> "REGISTER"
            Mode.FORGOT -> "RESET"
            Mode.CODE_LOGIN -> "LOGIN"
            else -> return
        }
        val mail = when (mode) {
            Mode.CODE_LOGIN -> identifier.trim()
            else -> email.trim()
        }
        if (!mail.contains("@")) {
            error = if (mode == Mode.CODE_LOGIN) "验证码登录请使用邮箱" else "请先填写邮箱"
            return
        }
        if (mode == Mode.REGISTER && !adultConfirmed) {
            error = "请先确认你已经成年"
            return
        }
        if (seconds > 0 || sending) return

        viewModelScope.launch {
            sending = true
            error = null
            notice = null
            val birthDate: String? = null
            repository.sendCode(
                email = mail,
                birthDate = birthDate,
                purpose = purpose,
                adultConfirmed = mode == Mode.REGISTER
            ).onSuccess { result ->
                notice = result.devCode
                    ?.let { "开发模式验证码：$it" }
                    ?: "验证码已发送，请查收邮件（含垃圾箱）"
                startCountdown()
            }.onFailure {
                error = it.message ?: "发送失败"
            }
            sending = false
        }
    }

    fun submit() {
        if (submitting) return
        error = null
        notice = null

        when (mode) {
            Mode.LOGIN -> {
                if (identifier.isBlank()) {
                    error = "请输入邮箱或手机号"
                    return
                }
                if (password.isBlank()) {
                    error = "请输入密码"
                    return
                }
                launchSubmit {
                    repository.loginPassword(identifier.trim(), password)
                        .onFailure { failure ->
                            if (failure is CloudException && failure.code == "PASSWORD_NOT_SET") {
                                mode = Mode.CODE_LOGIN
                                error = "该账号尚未设置密码，请用验证码登录并设置密码"
                            } else {
                                throw failure
                            }
                        }
                }
            }

            Mode.CODE_LOGIN -> {
                if (!identifier.contains("@")) {
                    error = "验证码登录请使用邮箱"
                    return
                }
                if (code.length != 8) {
                    error = "请输入 8 位验证码"
                    return
                }
                launchSubmit { repository.loginCode(identifier.trim(), code.trim()) }
            }

            Mode.REGISTER -> {
                if (!adultConfirmed) {
                    error = "请先确认你已经成年"
                    return
                }
                if (nickname.isBlank()) {
                    error = "请填写昵称"
                    return
                }
                if (phone.isBlank()) {
                    error = "请填写手机号"
                    return
                }
                passwordProblem(password)?.let {
                    error = it
                    return
                }
                if (password != confirmPassword) {
                    error = "两次输入的密码不一致"
                    return
                }
                if (!email.contains("@")) {
                    error = "请填写邮箱"
                    return
                }
                if (code.length != 8) {
                    error = "请输入 8 位验证码"
                    return
                }
                launchSubmit {
                    repository.register(
                        username = nickname.trim(),
                        phone = phone.trim(),
                        email = email.trim(),
                        password = password,
                        code = code.trim(),
                        adultConfirmed = true
                    ).onSuccess {
                        identifier = email.trim()
                        mode = Mode.LOGIN
                        password = ""
                        confirmPassword = ""
                        code = ""
                        notice = "注册成功，请用密码登录"
                    }
                }
            }

            Mode.FORGOT -> {
                if (!email.contains("@")) {
                    error = "请填写注册邮箱"
                    return
                }
                if (code.length != 8) {
                    error = "请输入 8 位验证码"
                    return
                }
                passwordProblem(password)?.let {
                    error = it
                    return
                }
                if (password != confirmPassword) {
                    error = "两次输入的密码不一致"
                    return
                }
                launchSubmit {
                    repository.resetPassword(email.trim(), code.trim(), password)
                }
            }

            Mode.SET_PASSWORD -> {
                passwordProblem(password)?.let {
                    error = it
                    return
                }
                if (password != confirmPassword) {
                    error = "两次输入的密码不一致"
                    return
                }
                launchSubmit { repository.setPassword(password) }
            }
        }
    }

    private fun launchSubmit(block: suspend () -> Result<*>) {
        viewModelScope.launch {
            submitting = true
            try {
                block().onFailure { error = it.message ?: "操作失败" }
            } catch (t: Throwable) {
                error = t.message ?: "操作失败"
            }
            submitting = false
        }
    }

    fun logout() {
        viewModelScope.launch { repository.logout() }
    }

    private fun startCountdown() {
        timer?.cancel()
        seconds = 60
        timer = viewModelScope.launch {
            while (seconds > 0) {
                delay(1_000)
                seconds -= 1
            }
        }
    }

    companion object {
        fun passwordProblem(value: String): String? = when {
            value.length !in 8..20 -> "密码长度需为 8–20 位"
            !value.any { it.isLetter() } -> "密码需至少包含 1 个字母"
            !value.any { it.isDigit() } -> "密码需至少包含 1 个数字"
            else -> null
        }
    }
}
