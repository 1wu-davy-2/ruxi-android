package com.ruxi.app.data.cloud

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class CloudUser(
    val id: String,
    val username: String,
    val email: String,
    val phone: String = "",
    val gender: String = "OTHER",
    val birthDate: String = "",
    val status: String = "ACTIVE",
    val mustSetPassword: Boolean = false,
    val plan: String = "FREE",
    val quotaTotal: Int = 0,
    val quotaUsed: Int = 0,
    val quotaRemaining: Int = 0,
    val createdAt: String = ""
)

@Serializable
data class CodeRequest(
    val email: String,
    val birthDate: String? = null,
    val purpose: String,
    val adultConfirmed: Boolean = false
)

@Serializable
data class RegisterRequest(
    val username: String,
    val phone: String,
    val email: String,
    val password: String,
    val code: String,
    val gender: String = "OTHER",
    val birthDate: String? = null,
    val adultConfirmed: Boolean = false
)

@Serializable
data class LoginRequest(
    val identifier: String,
    val password: String? = null,
    val code: String? = null
)

@Serializable
data class ResetPasswordRequest(
    val email: String,
    val code: String,
    val password: String
)

@Serializable
data class SetPasswordRequest(
    val password: String
)

@Serializable
data class UsageConsumeRequest(
    val idempotencyKey: String,
    val conversationId: String? = null,
    val kind: String = "CHAT"
)

@Serializable
data class UsageResponse(
    val ok: Boolean = true,
    val idempotent: Boolean = false,
    val plan: String = "FREE",
    val quotaTotal: Int = 0,
    val quotaUsed: Int = 0,
    val quotaRemaining: Int = 0,
    val quotaResetAt: String? = null
)

@Serializable
data class CodeResponse(
    val ok: Boolean = true,
    val expiresIn: Int = 600,
    val devCode: String? = null
)

@Serializable
data class SessionResponse(
    val accessToken: String,
    val user: CloudUser
)

@Serializable
data class UserResponse(
    val user: CloudUser
)

@Serializable
data class ErrorBody(
    val error: ErrorDetail? = null
)

@Serializable
data class ErrorDetail(
    val code: String = "",
    val message: String = ""
)

@Serializable
data class LogoutResponse(
    val ok: Boolean = true
)

@Serializable
data class CloudConfig(
    @SerialName("baseUrl") val baseUrl: String
)

@Serializable
data class ApiKeyUpload(
    val provider: String = "openai-compatible",
    val baseUrl: String,
    val model: String,
    val apiKey: String
)
