package com.ruxi.app.ui.account

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.ruxi.app.data.LocalProfile
import com.ruxi.app.data.ProfileStore
import com.ruxi.app.data.cloud.CloudAuthRepository
import com.ruxi.app.data.cloud.CloudConfigStore
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

class AccountViewModel(
    private val repository: CloudAuthRepository,
    private val configStore: CloudConfigStore,
    private val profile: LocalProfile
) : ViewModel() {

    val session = repository.session

    var baseUrl by mutableStateOf(CloudConfigStore.DEFAULT_BASE_URL)
        private set

    var mode by mutableStateOf("LOGIN")
        private set
    var username by mutableStateOf(profile.nickname)
    var phone by mutableStateOf("")
    var email by mutableStateOf("")
    var gender by mutableStateOf(profile.gender)
    var adultConfirmed by mutableStateOf(false)
    var code by mutableStateOf("")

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
        viewModelScope.launch {
            baseUrl = configStore.baseUrl.first()
        }
    }

    fun switchMode(next: String) {
        if (mode == next) return
        mode = next
        error = null
        notice = null
    }

    fun sendCode() {
        val mail = email.trim()
        if (!mail.contains("@")) {
            error = "请先填写邮箱"
            return
        }
        if (mode == "REGISTER" && !adultConfirmed) {
            error = "请先确认你已经成年"
            return
        }
        if (!ProfileStore.isAdult(profile.birthDate)) {
            error = "年龄校验未通过，无法注册"
            return
        }
        if (seconds > 0 || sending) return

        viewModelScope.launch {
            sending = true
            error = null
            notice = null
            repository.sendCode(
                email = mail,
                birthDate = if (mode == "REGISTER") profile.birthDate else null,
                purpose = if (mode == "REGISTER") "REGISTER" else "LOGIN"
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
            "REGISTER" -> {
                if (username.isBlank()) {
                    error = "请填写用户名"
                    return
                }
                if (phone.isBlank()) {
                    error = "请填写手机号"
                    return
                }
                if (!email.contains("@")) {
                    error = "请填写邮箱"
                    return
                }
                if (!adultConfirmed) {
                    error = "请先确认你已经成年"
                    return
                }
                if (!ProfileStore.isAdult(profile.birthDate)) {
                    error = "未满 18 周岁，无法注册"
                    return
                }
                if (code.length != 6) {
                    error = "请输入 6 位验证码"
                    return
                }
                viewModelScope.launch {
                    submitting = true
                    repository.register(
                        username = username.trim(),
                        phone = phone.trim(),
                        email = email.trim(),
                        gender = gender,
                        birthDate = profile.birthDate,
                        code = code.trim()
                    ).onFailure { error = it.message ?: "注册失败" }
                    submitting = false
                }
            }

            else -> {
                if (!email.contains("@")) {
                    error = "请填写邮箱"
                    return
                }
                if (code.length != 6) {
                    error = "请输入 6 位验证码"
                    return
                }
                viewModelScope.launch {
                    submitting = true
                    repository.login(email.trim(), code.trim())
                        .onFailure { error = it.message ?: "登录失败" }
                    submitting = false
                }
            }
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
}
