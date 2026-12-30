package com.imbeshat.learnimbe

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Matrix
import android.graphics.SurfaceTexture
import android.graphics.drawable.GradientDrawable
import android.media.MediaPlayer
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.TypedValue
import android.view.Gravity
import android.view.Surface
import android.view.TextureView
import android.view.ViewGroup
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import kotlin.math.max
import kotlin.math.min

class MainActivity : AppCompatActivity() {

    private lateinit var rootContainer: FrameLayout
    private lateinit var webView: WebView
    private var splashOverlay: FrameLayout? = null
    private var splashTextureView: TextureView? = null
    private var splashPlayer: MediaPlayer? = null
    private var splashSurface: Surface? = null
    private var splashVideoWidth = 1080
    private var splashVideoHeight = 1920
    private var splashDismissed = false
    private val mainHandler = Handler(Looper.getMainLooper())
    private val splashFailsafe = Runnable { dismissStartupSplash() }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)

        rootContainer = FrameLayout(this).apply {
            setBackgroundColor(0xFF08090D.toInt())
        }
        webView = WebView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(0xFF08090D.toInt())
        }
        rootContainer.addView(webView)
        setContentView(rootContainer)

        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { _, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            val lp = webView.layoutParams as FrameLayout.LayoutParams
            lp.setMargins(bars.left, bars.top, bars.right, bars.bottom)
            webView.layoutParams = lp
            insets
        }

        with(webView.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = true
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            mediaPlaybackRequiresUserGesture = false
            userAgentString = "$userAgentString LearnImbeNativeSplash/1"
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                val uri = request?.url ?: return null
                if (uri.host == "learnimbe.local") {
                    var relPath = uri.path?.trimStart('/') ?: ""
                    if (relPath.isEmpty()) relPath = "index.html"
                    return try {
                        val stream = assets.open("www/$relPath")
                        val mime = when {
                            relPath.endsWith(".html") -> "text/html"
                            relPath.endsWith(".js") -> "application/javascript"
                            relPath.endsWith(".css") -> "text/css"
                            relPath.endsWith(".png") -> "image/png"
                            relPath.endsWith(".jpg") -> "image/jpeg"
                            relPath.endsWith(".svg") -> "image/svg+xml"
                            relPath.endsWith(".mp4") -> "video/mp4"
                            relPath.endsWith(".json") -> "application/json"
                            else -> "application/octet-stream"
                        }
                        WebResourceResponse(mime, "UTF-8", stream)
                    } catch (_: Exception) {
                        try {
                            WebResourceResponse("text/html", "UTF-8", assets.open("www/index.html"))
                        } catch (_: Exception) {
                            null
                        }
                    }
                }
                return super.shouldInterceptRequest(view, request)
            }

            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val url = request?.url ?: return false
                if (url.host == "learnimbe.local" || url.host == "127.0.0.1" || url.host == "localhost") {
                    return false
                }
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url.toString())))
                return true
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) webView.goBack() else finish()
            }
        })

        webView.loadUrl("http://learnimbe.local/index.html")
        attachStartupSplash()
    }

    private fun attachStartupSplash() {
        val density = resources.displayMetrics.density
        val overlay = FrameLayout(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(0xFF02091E.toInt())
            isClickable = true
            isFocusable = true
        }

        val textureView = TextureView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }
        splashTextureView = textureView

        val skipBtn = TextView(this).apply {
            text = "Skip"
            setTextColor(0xFFD8E4FF.toInt())
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            setPadding((16 * density).toInt(), (8 * density).toInt(), (16 * density).toInt(), (8 * density).toInt())
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = 999f * density
                setColor(0x1FFFFFFF)
                setStroke((1 * density).toInt(), 0x33FFFFFF)
            }
            setOnClickListener { dismissStartupSplash() }
        }
        val skipLp = FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.BOTTOM or Gravity.END
        ).apply {
            setMargins(0, 0, (20 * density).toInt(), (36 * density).toInt())
        }

        ViewCompat.setOnApplyWindowInsetsListener(skipBtn) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            val lp = v.layoutParams as FrameLayout.LayoutParams
            lp.setMargins(0, 0, bars.right + (20 * density).toInt(), bars.bottom + (28 * density).toInt())
            v.layoutParams = lp
            insets
        }

        textureView.surfaceTextureListener = object : TextureView.SurfaceTextureListener {
            override fun onSurfaceTextureAvailable(st: SurfaceTexture, width: Int, height: Int) {
                if (splashDismissed) return
                applySplashVideoTransform(textureView, width, height)
                startSplashVideo(Surface(st))
            }

            override fun onSurfaceTextureSizeChanged(st: SurfaceTexture, width: Int, height: Int) {
                applySplashVideoTransform(textureView, width, height)
            }

            override fun onSurfaceTextureDestroyed(st: SurfaceTexture): Boolean {
                releaseSplashPlayer()
                return true
            }

            override fun onSurfaceTextureUpdated(st: SurfaceTexture) = Unit
        }

        overlay.addView(textureView)
        overlay.addView(skipBtn, skipLp)
        rootContainer.addView(overlay)
        splashOverlay = overlay

        // Failsafe ensures user never stalls on splash even if hardware codec errors
        mainHandler.postDelayed(splashFailsafe, 3500L)
    }

    private fun applySplashVideoTransform(tv: TextureView, viewW: Int, viewH: Int) {
        if (viewW <= 0 || viewH <= 0 || splashVideoWidth <= 0 || splashVideoHeight <= 0) return
        val vw = viewW.toFloat()
        val vh = viewH.toFloat()
        val videoW = splashVideoWidth.toFloat()
        val videoH = splashVideoHeight.toFloat()
        // Edge-to-edge centerCrop in portrait orientation, uncropped centerInside in landscape
        val scale = if (vh >= vw) max(vw / videoW, vh / videoH) else min(vw / videoW, vh / videoH)
        val sx = (videoW * scale) / vw
        val sy = (videoH * scale) / vh
        val matrix = Matrix()
        matrix.setScale(sx, sy, vw / 2f, vh / 2f)
        tv.setTransform(matrix)
    }

    private fun startSplashVideo(surface: Surface) {
        releaseSplashPlayer()
        splashSurface = surface
        val player = MediaPlayer()
        splashPlayer = player
        try {
            val afd = resources.openRawResourceFd(R.raw.startup_intro)
            afd.use {
                player.setDataSource(it.fileDescriptor, it.startOffset, it.length)
            }
            player.setSurface(surface)
            player.setOnVideoSizeChangedListener { _, w, h ->
                if (w > 0 && h > 0) {
                    splashVideoWidth = w
                    splashVideoHeight = h
                    splashTextureView?.let { tv ->
                        applySplashVideoTransform(tv, tv.width, tv.height)
                    }
                }
            }
            player.setOnPreparedListener { mp ->
                if (!splashDismissed) {
                    mp.start()
                }
            }
            player.setOnCompletionListener { dismissStartupSplash() }
            player.setOnErrorListener { _, _, _ ->
                dismissStartupSplash()
                true
            }
            player.prepareAsync()
        } catch (_: Exception) {
            dismissStartupSplash()
        }
    }

    private fun releaseSplashPlayer() {
        try {
            splashPlayer?.let { mp ->
                if (mp.isPlaying) mp.stop()
                mp.reset()
                mp.release()
            }
        } catch (_: Exception) {
        } finally {
            splashPlayer = null
        }
        try {
            splashSurface?.release()
        } catch (_: Exception) {
        } finally {
            splashSurface = null
        }
    }

    private fun dismissStartupSplash() {
        if (splashDismissed) return
        splashDismissed = true
        mainHandler.removeCallbacks(splashFailsafe)
        val overlay = splashOverlay
        splashOverlay = null
        try {
            if (splashPlayer?.isPlaying == true) splashPlayer?.pause()
        } catch (_: Exception) {
        }
        if (overlay == null) {
            releaseSplashPlayer()
            return
        }
        overlay.animate()
            .alpha(0f)
            .setDuration(350L)
            .withEndAction {
                releaseSplashPlayer()
                (overlay.parent as? ViewGroup)?.removeView(overlay)
            }
            .start()
    }

    override fun onPause() {
        super.onPause()
        if (!splashDismissed) {
            dismissStartupSplash()
        }
    }

    override fun onDestroy() {
        mainHandler.removeCallbacks(splashFailsafe)
        releaseSplashPlayer()
        super.onDestroy()
    }
}
