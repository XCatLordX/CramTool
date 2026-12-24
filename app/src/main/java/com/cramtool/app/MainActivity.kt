package com.cramtool.app

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import com.cramtool.app.docs.DocumentImporter
import com.cramtool.app.ui.CramNavHost
import com.cramtool.app.ui.theme.CramTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        if (savedInstanceState == null) handleIntent(intent)
        val settings = (application as CramApp).settings
        setContent {
            val mode by settings.themeMode.collectAsState()
            val dynamic by settings.dynamicColor.collectAsState()
            val color by settings.themeColor.collectAsState()
            val pureBlack by settings.pureBlack.collectAsState()
            CramTheme(mode, dynamic, color, pureBlack) {
                CramNavHost()
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIntent(intent)
    }

    private fun handleIntent(intent: Intent?) {
        intent ?: return
        // PDF／Word／PPT：交給筆記頁匯入
        val docUri = when (intent.action) {
            Intent.ACTION_VIEW -> intent.data
            Intent.ACTION_SEND -> intent.streamUri()
            else -> null
        }
        if (docUri != null && DocumentImporter.looksLikeDocument(intent.type ?: contentResolver.getType(docUri), DocumentImporter.displayName(this, docUri))) {
            SessionStore.pendingDocument.value = docUri
            return
        }
        val text: String? = when (intent.action) {
            Intent.ACTION_SEND -> intent.getStringExtra(Intent.EXTRA_TEXT)
                ?: intent.streamUri()?.let { readUri(it) }
            Intent.ACTION_VIEW -> intent.data?.let { readUri(it) }
            else -> null
        }
        if (!text.isNullOrBlank()) SessionStore.pendingImport.value = text
    }

    @Suppress("DEPRECATION")
    private fun Intent.streamUri(): Uri? = getParcelableExtra(Intent.EXTRA_STREAM)

    private fun readUri(uri: Uri): String? = runCatching {
        contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }
    }.getOrNull()
}
