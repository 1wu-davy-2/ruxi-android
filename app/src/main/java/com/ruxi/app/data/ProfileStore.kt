package com.ruxi.app.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onStart
import java.time.LocalDate
import java.time.Period

private val Context.profileDataStore by preferencesDataStore(name = "ruxi_profile")

data class LocalProfile(
    val nickname: String,
    val gender: String,
    val birthDate: String,
    val adultConfirmed: Boolean
)

sealed interface ProfileState {
    data object Loading : ProfileState
    data object Missing : ProfileState
    data class Ready(val profile: LocalProfile) : ProfileState
}

class ProfileStore(private val context: Context) {

    /**
     * 关键：null 既可能是「还没读到」也可能是「还没填写」。
     * 用三态区分，否则首装会永远停在 Loading。
     */
    val state: Flow<ProfileState> = context.profileDataStore.data
        .map { prefs ->
            val nickname = prefs[NICKNAME]
            val birth = prefs[BIRTH_DATE]
            if (nickname.isNullOrBlank() || birth.isNullOrBlank()) {
                ProfileState.Missing
            } else {
                ProfileState.Ready(
                    LocalProfile(
                        nickname = nickname,
                        gender = prefs[GENDER] ?: "OTHER",
                        birthDate = birth,
                        adultConfirmed = isAdult(birth)
                    )
                )
            }
        }
        .onStart { emit(ProfileState.Loading) }
        .catch { emit(ProfileState.Missing) }

    /** 给只关心「有没有资料」的调用方用的便捷视图；跳过 Loading，避免首次取到 null。 */
    val profile: Flow<LocalProfile?> = state
        .filter { it !is ProfileState.Loading }
        .map { (it as? ProfileState.Ready)?.profile }

    suspend fun save(nickname: String, gender: String, birthDate: String) {
        context.profileDataStore.edit { prefs ->
            prefs[NICKNAME] = nickname.trim()
            prefs[GENDER] = gender
            prefs[BIRTH_DATE] = birthDate
        }
    }

    suspend fun clear() {
        context.profileDataStore.edit { it.clear() }
    }

    companion object {
        private val NICKNAME = stringPreferencesKey("nickname")
        private val GENDER = stringPreferencesKey("gender")
        private val BIRTH_DATE = stringPreferencesKey("birth_date")

        fun parseBirthDate(raw: String): LocalDate? =
            runCatching { LocalDate.parse(raw.trim()) }.getOrNull()

        fun isAdult(birthDate: String, today: LocalDate = LocalDate.now()): Boolean {
            val birth = parseBirthDate(birthDate) ?: return false
            if (birth.isAfter(today)) return false
            return Period.between(birth, today).years >= 18
        }
    }
}
