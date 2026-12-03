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
    val createdAt: String = ""
)

@Serializable
data class CodeRequest(
    val email: String,
    val birthDate: String? = null,
    val purpose: String
)

@Serializable
data class RegisterRequest(
    val username: String,
    val phone: String,
    val email: String,
    val gender: String,
    val birthDate: String,
    val code: String
)

@Serializable
data class LoginRequest(
    val identifier: String,
    val code: String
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
