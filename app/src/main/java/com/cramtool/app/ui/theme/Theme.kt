package com.cramtool.app.ui.theme

import android.app.Activity
import android.os.Build
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat
import com.cramtool.app.data.ThemeColor
import com.cramtool.app.data.ThemeMode

val CorrectGreen = Color(0xFF2E7D32)
val WrongRed = Color(0xFFC62828)

private val White = Color.White
private val Black = Color.Black
private val Neutral = Color(0xFF5F6368)

/** 由主色推出整套淺色配色：容器、背景都帶一點主色調 */
fun lightSchemeFor(c: ThemeColor): ColorScheme {
    val p = Color(c.light)
    val surface = lerp(White, p, 0.025f)
    return lightColorScheme(
        primary = p, onPrimary = White,
        primaryContainer = lerp(White, p, 0.18f), onPrimaryContainer = lerp(p, Black, 0.5f),
        secondary = lerp(p, Neutral, 0.45f), onSecondary = White,
        secondaryContainer = lerp(White, p, 0.12f), onSecondaryContainer = lerp(p, Black, 0.55f),
        tertiary = lerp(p, Color(0xFF00897B), 0.35f), onTertiary = White,
        tertiaryContainer = lerp(White, p, 0.1f), onTertiaryContainer = lerp(p, Black, 0.55f),
        background = surface, surface = surface,
        surfaceVariant = lerp(Color(0xFFF1F1F4), p, 0.07f), onSurfaceVariant = Color(0xFF45464F),
        surfaceContainerLowest = White,
        surfaceContainerLow = lerp(White, p, 0.035f),
        surfaceContainer = lerp(White, p, 0.05f),
        surfaceContainerHigh = lerp(White, p, 0.07f),
        surfaceContainerHighest = lerp(White, p, 0.09f),
        surfaceTint = p,
    )
}

/** 深色配色；pureBlack = 背景用純黑 */
fun darkSchemeFor(c: ThemeColor, pureBlack: Boolean): ColorScheme {
    val p = Color(c.dark)
    val base = if (pureBlack) Black else Color(0xFF121316)
    val bg = if (pureBlack) Black else lerp(base, p, 0.04f)
    return darkColorScheme(
        primary = p, onPrimary = lerp(Color(c.light), Black, 0.55f),
        primaryContainer = lerp(Color(c.light), Black, 0.35f), onPrimaryContainer = lerp(p, White, 0.6f),
        secondary = lerp(p, Color(0xFFBDBDBD), 0.4f), onSecondary = lerp(Color(c.light), Black, 0.6f),
        secondaryContainer = lerp(base, p, 0.22f), onSecondaryContainer = lerp(p, White, 0.65f),
        tertiary = lerp(p, Color(0xFF80CBC4), 0.35f), onTertiary = Black,
        tertiaryContainer = lerp(base, p, 0.18f), onTertiaryContainer = lerp(p, White, 0.65f),
        background = bg, surface = bg,
        surfaceVariant = lerp(Color(0xFF2B2C31), p, 0.08f), onSurfaceVariant = Color(0xFFC6C6D0),
        surfaceContainerLowest = if (pureBlack) Black else lerp(Color(0xFF0D0E11), p, 0.02f),
        surfaceContainerLow = lerp(if (pureBlack) Color(0xFF0B0B0C) else Color(0xFF1A1B1F), p, 0.04f),
        surfaceContainer = lerp(if (pureBlack) Color(0xFF121214) else Color(0xFF1E1F23), p, 0.05f),
        surfaceContainerHigh = lerp(if (pureBlack) Color(0xFF1A1A1D) else Color(0xFF282A2E), p, 0.06f),
        surfaceContainerHighest = lerp(if (pureBlack) Color(0xFF242428) else Color(0xFF333439), p, 0.07f),
        surfaceTint = p,
    )
}

@Composable
fun CramTheme(
    mode: ThemeMode = ThemeMode.SYSTEM,
    dynamicColor: Boolean = true,
    color: ThemeColor = ThemeColor.INDIGO,
    pureBlack: Boolean = false,
    content: @Composable () -> Unit,
) {
    val dark = when (mode) {
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
        ThemeMode.LIGHT -> false
        ThemeMode.DARK -> true
    }
    val ctx = LocalContext.current
    val scheme = when {
        dynamicColor && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ->
            if (dark) dynamicDarkColorScheme(ctx).let { s -> if (pureBlack) s.copy(background = Black, surface = Black, surfaceContainerLowest = Black) else s }
            else dynamicLightColorScheme(ctx)
        dark -> darkSchemeFor(color, pureBlack)
        else -> lightSchemeFor(color)
    }
    // App 自選深淺色時，狀態列／導覽列圖示顏色也要跟著換
    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val window = (view.context as? Activity)?.window ?: return@SideEffect
            WindowCompat.getInsetsController(window, view).apply {
                isAppearanceLightStatusBars = !dark
                isAppearanceLightNavigationBars = !dark
            }
        }
    }
    MaterialTheme(colorScheme = scheme, content = content)
}
