package com.ruxi.app.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import java.time.LocalDate
import java.time.Period

private val Context.profileDataStore by preferencesDataStore(name = "ruxi_profile")

data class LocalProfile(
    val nickname: String,
    val gender: String,
    val birthDate: String,
    val adultConfirmed: Boolean
)

class ProfileStore(private val context: Context) {

    val profile: Flow<LocalProfile?> = context.profileDataStore.data.map { prefs ->
        val nickname = prefs[NICKNAME] ?: return@map null
        val birth = prefs[BIRTH_DATE] ?: return@map null
        LocalProfile(
            nickname = nickname,
            gender = prefs[GENDER] ?: "OTHER",
            birthDate = birth,
            adultConfirmed = isAdult(birth)
        )
    }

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
