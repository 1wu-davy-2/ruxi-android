package com.ruxi.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val Ink = Color(0xFF0B0A0F)
private val InkElevated = Color(0xFF15121B)
private val Rose = Color(0xFFE7A3AC)
private val Amber = Color(0xFFE6C283)
private val TextPrimary = Color(0xFFF1EBF2)
private val TextSecondary = Color(0xFFB6ACBE)
private val Outline = Color(0xFF3A3244)

private val RuxiColorScheme = darkColorScheme(
    primary = Rose,
    onPrimary = Color(0xFF2B1216),
    secondary = Amber,
    onSecondary = Color(0xFF2B2110),
    background = Ink,
    onBackground = TextPrimary,
    surface = InkElevated,
    onSurface = TextPrimary,
    surfaceVariant = Color(0xFF1E1926),
    onSurfaceVariant = TextSecondary,
    outline = Outline
)

@Composable
fun RuxiTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = RuxiColorScheme,
        content = content
    )
}
