package com.ruxi.app

import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.webkit.CookieManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts

/**
 * React 版外壳：加载服务器上的 /app/。
 *
 * 这样 UI 由 webapp/ 统一维护，Android 只负责 WebView、返回栈和文件选择。
 * 旧的原生 Compose 页面仍保留在源码里，但不再作为入口。
 */
class MainActivity : ComponentActivity() {

    private lateinit var webView: WebView
    private var fileCallback: ValueCallback<Array<Uri>>? = null

    private val filePicker = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        fileCallback?.onReceiveValue(
            WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        )
        fileCallback = null
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val debuggable = (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0
        WebView.setWebContentsDebuggingEnabled(debuggable)

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#0B0A0F"))

            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.allowContentAccess = true
            settings.allowFileAccess = false
            settings.loadsImagesAutomatically = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            settings.userAgentString = "${settings.userAgentString} RuxiApp/0.7.0"

            webViewClient = object : WebViewClient() {
                override fun onReceivedError(
                    view: WebView,
                    request: WebResourceRequest,
                    error: WebResourceError
                ) {
                    if (request.isForMainFrame) {
                        showOffline(error.description?.toString().orEmpty())
                    }
                }
            }

            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(
                    view: WebView,
                    callback: ValueCallback<Array<Uri>>,
                    params: FileChooserParams
                ): Boolean {
                    fileCallback?.onReceiveValue(null)
                    fileCallback = callback
                    return try {
                        filePicker.launch(
                            Intent(Intent.ACTION_GET_CONTENT).apply {
                                addCategory(Intent.CATEGORY_OPENABLE)
                                type = "*/*"
                            }
                        )
                        true
                    } catch (_: Exception) {
                        fileCallback = null
                        false
                    }
                }
            }

            loadUrl(WEB_APP_URL)
        }

        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true)

        setContentView(webView)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) webView.goBack() else finish()
            }
        })
    }

    private fun showOffline(detail: String) {
        val safeDetail = detail.replace("<", "&lt;").replace(">", "&gt;")
        val html = """
            <!DOCTYPE html>
            <html lang="zh-CN"><head><meta name="viewport" content="width=device-width,initial-scale=1">
            <style>
              body{margin:0;height:100dvh;display:flex;align-items:center;justify-content:center;
                background:#0B0A0F;color:#FAF6FB;font-family:-apple-system,"PingFang SC",sans-serif}
              main{padding:28px;max-width:340px}
              h1{font-size:22px;letter-spacing:.08em;margin:0 0 10px}
              p{color:#DCCFE3;font-size:14px;line-height:1.7;margin:0 0 20px}
              button{width:100%;height:46px;border:0;border-radius:14px;background:#F3B6BF;
                color:#2B1216;font-size:15px;font-weight:600}
            </style></head>
            <body><main>
              <h1>连不上入戏</h1>
              <p>请检查网络，或稍后重试。<br><small>$safeDetail</small></p>
              <button onclick="location.href='$WEB_APP_URL'">重试</button>
            </main></body></html>
        """.trimIndent()
        webView.loadDataWithBaseURL(WEB_APP_URL, html, "text/html", "utf-8", null)
    }

    companion object {
        // 服务器部署后改成你的域名；带 /app/ 结尾。
        private const val WEB_APP_URL = "http://101.43.75.72:8000/app/"
    }
}
