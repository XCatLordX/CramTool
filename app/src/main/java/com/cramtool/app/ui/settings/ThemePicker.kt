package com.cramtool.app.ui.settings

import android.os.Build
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Wallpaper
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.cramtool.app.data.ThemeColor
import com.cramtool.app.data.ThemeMode

/** 主題色選擇：一排色票，點了立刻套用（第一個是 Android 12 以上的「依桌布配色」） */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ThemeColorPicker(mode: ThemeMode, dynamic: Boolean, color: ThemeColor, onDynamic: () -> Unit, onColor: (ThemeColor) -> Unit) {
    val dark = when (mode) { ThemeMode.SYSTEM -> isSystemInDarkTheme(); ThemeMode.LIGHT -> false; ThemeMode.DARK -> true }
    val canDynamic = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
    Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) {
        Text("主題色", style = MaterialTheme.typography.bodyLarge)
        FlowRow(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (canDynamic) Swatch(
                label = "桌布", selected = dynamic, onClick = onDynamic,
                fill = Brush.sweepGradient(listOf(Color(0xFFE57373), Color(0xFFFFD54F), Color(0xFF81C784), Color(0xFF64B5F6), Color(0xFFBA68C8), Color(0xFFE57373))),
                icon = { Icon(Icons.Default.Wallpaper, null, tint = Color.White, modifier = Modifier.size(20.dp)) },
            )
            ThemeColor.entries.forEach { c ->
                Swatch(label = c.label, selected = !(dynamic && canDynamic) && color == c, onClick = { onColor(c) },
                    fill = Brush.linearGradient(listOf(Color(if (dark) c.dark else c.light), Color(if (dark) c.dark else c.light))))
            }
        }
    }
}

@Composable
private fun Swatch(label: String, selected: Boolean, onClick: () -> Unit, fill: Brush, icon: (@Composable () -> Unit)? = null) {
    Column(
        Modifier.width(56.dp).clickable(role = Role.RadioButton, onClick = onClick)
            .semantics { contentDescription = "主題色：$label"; this.selected = selected },
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(
            Modifier.size(44.dp)
                .border(if (selected) 3.dp else 0.dp, if (selected) MaterialTheme.colorScheme.onSurface else Color.Transparent, CircleShape)
                .padding(if (selected) 5.dp else 0.dp)
                .background(fill, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            if (selected) Icon(Icons.Default.Check, null, tint = Color.White, modifier = Modifier.size(20.dp))
            else icon?.invoke()
        }
        Text(label, style = MaterialTheme.typography.labelSmall, textAlign = TextAlign.Center, maxLines = 1, modifier = Modifier.padding(top = 4.dp))
    }
}
