import JSZip from 'jszip';
import fs from 'fs';
import path from 'path';
import { buildDesktopUsbLauncherZip } from './usbLauncher.ts';

export interface AndroidProjectConfig {
  appName: string;
  packageId: string;
  versionName: string;
  versionCode: number;
  serverUrl: string;
  launchMode: 'offline_embedded' | 'lan_server';
  orientation: 'sensorLandscape' | 'landscape' | 'fullSensor';
  autoStartOnBoot: boolean;
  keepScreenOn: boolean;
  allowCleartextLan: boolean;
  defaultReceiverMode: boolean;
}

export function sanitizeConfig(raw: Partial<AndroidProjectConfig>): AndroidProjectConfig {
  const safeName = String(raw.appName || 'AirCast TV Offline')
    .replace(/[\r\n]/g, ' ')
    .trim()
    .slice(0, 40) || 'AirCast TV Offline';

  const rawPkg = String(raw.packageId || 'com.aircast.tv.offline').trim().toLowerCase();
  const safePkg = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(rawPkg)
    ? rawPkg.slice(0, 80)
    : 'com.aircast.tv.offline';

  const rawVer = String(raw.versionName || '1.0.0').trim();
  const safeVer = /^\d+\.\d+\.\d+$/.test(rawVer) ? rawVer : '1.0.0';

  const rawCode = Number(raw.versionCode);
  const safeCode = Number.isInteger(rawCode) && rawCode >= 1 && rawCode <= 99999 ? rawCode : 1;

  let safeUrl = '';
  if (raw.serverUrl && typeof raw.serverUrl === 'string') {
    const trimmed = raw.serverUrl.trim();
    if (/^https?:\/\/[a-zA-Z0-9.:_\-\/]+(\?[a-zA-Z0-9=&_\-]*)?$/.test(trimmed)) {
      safeUrl = trimmed.slice(0, 200);
    }
  }

  const orientation: AndroidProjectConfig['orientation'] =
    raw.orientation === 'landscape' || raw.orientation === 'fullSensor'
      ? raw.orientation
      : 'sensorLandscape';

  const launchMode: AndroidProjectConfig['launchMode'] =
    raw.launchMode === 'lan_server' && safeUrl ? 'lan_server' : 'offline_embedded';

  return {
    appName: safeName,
    packageId: safePkg,
    versionName: safeVer,
    versionCode: safeCode,
    serverUrl: safeUrl,
    launchMode,
    orientation,
    autoStartOnBoot: Boolean(raw.autoStartOnBoot),
    keepScreenOn: raw.keepScreenOn !== false,
    allowCleartextLan: raw.allowCleartextLan !== false,
    defaultReceiverMode: raw.defaultReceiverMode !== false,
  };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeKotlinString(str: string): string {
  return str
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\$/g, '\\$');
}

export function generateAndroidManifest(config: AndroidProjectConfig): string {
  const bootPermission = config.autoStartOnBoot
    ? `\n    <uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />`
    : '';

  const bootReceiver = config.autoStartOnBoot
    ? `
        <receiver
            android:name=".BootReceiver"
            android:enabled="true"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.QUICKBOOT_POWERON" />
            </intent-filter>
        </receiver>`
    : '';

  return `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <!-- Local Wi-Fi & WebRTC P2P permissions -->
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />
    <uses-permission android:name="android.permission.CHANGE_WIFI_MULTICAST_STATE" />
    <uses-permission android:name="android.permission.WAKE_LOCK" />
    <uses-permission android:name="android.permission.RECORD_AUDIO" />
    <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
    <uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30" />
    <uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />${bootPermission}

    <!-- Android TV Leanback support (non-required so it also installs on TV boxes/phones) -->
    <uses-feature
        android:name="android.software.leanback"
        android:required="false" />
    <uses-feature
        android:name="android.hardware.touchscreen"
        android:required="false" />
    <uses-feature
        android:name="android.hardware.microphone"
        android:required="false" />

    <application
        android:allowBackup="true"
        android:banner="@drawable/tv_banner"
        android:hardwareAccelerated="true"
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:roundIcon="@mipmap/ic_launcher"
        android:supportsRtl="true"
        android:theme="@style/Theme.AirCastTV"
        android:usesCleartextTraffic="${config.allowCleartextLan ? 'true' : 'false'}">

        <activity
            android:name=".MainActivity"
            android:banner="@drawable/tv_banner"
            android:configChanges="orientation|screenSize|screenLayout|keyboardHidden|keyboard|navigation|uiMode"
            android:exported="true"
            android:launchMode="singleTask"
            android:screenOrientation="${config.orientation}">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LEANBACK_LAUNCHER" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>

        <service
            android:name=".ScreenCaptureService"
            android:enabled="true"
            android:exported="false"
            android:foregroundServiceType="mediaProjection" />${bootReceiver}

    </application>
</manifest>
`;
}

function generateMainActivityKt(config: AndroidProjectConfig): string {
  const pkg = config.packageId;
  const configuredServerUrl =
    config.launchMode === 'lan_server' && config.serverUrl
      ? escapeKotlinString(config.serverUrl)
      : '';
  const defaultReceiverQuery = config.defaultReceiverMode ? '?mode=receiver&tv=1' : '';

  const keepAwakeFlag = config.keepScreenOn
    ? '        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)\n'
    : '';

  return `package ${pkg}

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.UiModeManager
import android.bluetooth.BluetoothManager
import android.content.BroadcastReceiver
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbManager
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.provider.Settings
import android.view.KeyEvent
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream

class MainActivity : ComponentActivity() {

    private var webView: WebView? = null
    private var localServer: LocalLanServer? = null
    private var lanDiscovery: LanDiscovery? = null
    private var immersiveEnabled: Boolean = true
    private var usbConnected: Boolean = false
    private var usbTethering: Boolean = false
    private var usbDeviceName: String = ""
    private var usbReceiverRegistered: Boolean = false
    private val assetHost = "appassets.androidplatform.net"
    private val embeddedFallbackUrl = "https://appassets.androidplatform.net/assets/www/index.html${defaultReceiverQuery}"
    private val configuredServerUrl = "${configuredServerUrl}"
    private val defaultReceiverQuery = "${defaultReceiverQuery}"

    private var pendingCastServerUrl: String = ""
    private var pendingCastPin: String = ""
    private var pendingCastSenderName: String = "Android Phone"
    private var pendingCastQuality: String = "hd"
    @Volatile private var pendingUsbPcUrl: String = ""
    @Volatile private var usbAdbAutoActive: Boolean = false

    private val audioPermissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { _ ->
            // Proceed to MediaProjection regardless (with audio if granted, video-only if denied)
            openMediaProjectionIntent()
        }

    private val screenCaptureLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val data = result.data
            if (result.resultCode == Activity.RESULT_OK && data != null) {
                try {
                    val intent = Intent(this, ScreenCaptureService::class.java).apply {
                        action = ScreenCaptureService.ACTION_START
                        putExtra(ScreenCaptureService.EXTRA_RESULT_CODE, result.resultCode)
                        putExtra(ScreenCaptureService.EXTRA_RESULT_DATA, data)
                        putExtra(ScreenCaptureService.EXTRA_SERVER_URL, pendingCastServerUrl)
                        putExtra(ScreenCaptureService.EXTRA_PIN, pendingCastPin)
                        putExtra(ScreenCaptureService.EXTRA_SENDER_NAME, pendingCastSenderName)
                        putExtra(ScreenCaptureService.EXTRA_QUALITY, pendingCastQuality)
                    }
                    ContextCompat.startForegroundService(this, intent)
                    dispatchNativeCastState("active", "Casting screen to \$pendingCastPin")
                } catch (e: Throwable) {
                    dispatchNativeCastState("error", e.localizedMessage ?: "Failed to start screen capture")
                }
            } else {
                dispatchNativeCastState("idle", "Screen capture permission canceled")
            }
        }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
${keepAwakeFlag}
        ScreenCaptureService.stateListener = { state, message ->
            runOnUiThread { dispatchNativeCastState(state, message) }
        }
        registerUsbReceiver()

        val server = LocalLanServer(applicationContext, 3000)
        server.usbCommandListener = { cmd, pin, pcUrl ->
            runOnUiThread {
                handleUsbCommand(cmd, pin, pcUrl)
            }
        }
        val serverStarted = try {
            server.start()
        } catch (_: Throwable) {
            false
        }
        val defaultName = listOf(Build.MANUFACTURER, Build.MODEL)
            .filter { it.isNotBlank() }
            .joinToString(" ")
            .ifBlank { "Android Device" }
        server.setFriendlyName(defaultName)
        if (serverStarted) {
            localServer = server
        }
        handleUsbLaunchIntent(intent)
        val isTv = try {
            val uiMode = getSystemService(Context.UI_MODE_SERVICE) as UiModeManager
            uiMode.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION
        } catch (_: Exception) {
            false
        }
        val discovery = LanDiscovery(
            context = applicationContext,
            serverPort = if (serverStarted) server.port else 3000,
            initialName = defaultName,
            initialDeviceType = if (isTv) "tv" else "phone"
        )
        try {
            discovery.start()
            lanDiscovery = discovery
        } catch (_: Throwable) {
        }

        val primaryStartUrl = if (configuredServerUrl.isNotEmpty()) {
            configuredServerUrl
        } else if (serverStarted) {
            "http://127.0.0.1:\${server.port}/\$defaultReceiverQuery"
        } else {
            embeddedFallbackUrl
        }

        try {
            val assetLoader = WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
                .build()

            val wv = WebView(this).apply {
                setBackgroundColor(Color.parseColor("#090C12"))
                isFocusable = true
                isFocusableInTouchMode = true
                overScrollMode = View.OVER_SCROLL_NEVER

                settings.apply {
                    javaScriptEnabled = true
                    domStorageEnabled = true
                    databaseEnabled = true
                    mediaPlaybackRequiresUserGesture = false
                    allowFileAccess = false
                    allowContentAccess = true
                    mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                    cacheMode = WebSettings.LOAD_DEFAULT
                    useWideViewPort = true
                    loadWithOverviewMode = true
                    setSupportZoom(false)
                    userAgentString = userAgentString + " AirCastTVApp/1.2"
                }

                addJavascriptInterface(AndroidTVBridge(this@MainActivity), "AndroidTVBridge")

                webViewClient = object : WebViewClient() {
                    override fun shouldInterceptRequest(
                        view: WebView,
                        request: WebResourceRequest
                    ): WebResourceResponse? {
                        if (request.url.host == assetHost) {
                            return assetLoader.shouldInterceptRequest(request.url)
                        }
                        return null
                    }

                    override fun onReceivedError(
                        view: WebView,
                        request: WebResourceRequest,
                        error: WebResourceError
                    ) {
                        if (request.isForMainFrame &&
                            request.url.host != assetHost &&
                            request.url.toString() != embeddedFallbackUrl
                        ) {
                            view.loadUrl(embeddedFallbackUrl)
                        }
                    }
                }

                webChromeClient = object : WebChromeClient() {
                    override fun onPermissionRequest(request: PermissionRequest) {
                        runOnUiThread {
                            try {
                                request.grant(request.resources)
                            } catch (_: Exception) {
                            }
                        }
                    }
                }

                setDownloadListener { url, _, _, _, _ ->
                    if (url.contains("desktop-usb-launcher") || url.contains("AirCast-PC-USB-Launcher.zip")) {
                        saveAssetZipToDownloads("www/AirCast-PC-USB-Launcher.zip", "AirCast-PC-USB-Launcher.zip")
                    }
                }
            }

            webView = wv
            setContentView(wv)
            wv.requestFocus()
            wv.post { hideSystemBars() }
            wv.loadUrl(primaryStartUrl)
        } catch (e: Throwable) {
            val tv = TextView(this).apply {
                setBackgroundColor(Color.parseColor("#090C12"))
                setTextColor(Color.WHITE)
                setPadding(48, 48, 48, 48)
                textSize = 16f
                text = "Unable to initialize Android System WebView.\\nPlease update 'Android System WebView' from Google Play Store.\\n\\n\${e.localizedMessage ?: ""}"
            }
            setContentView(tv)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleUsbLaunchIntent(intent)
    }

    private fun handleUsbLaunchIntent(launchIntent: Intent?) {
        val li = launchIntent ?: return
        val autoFlag = li.getBooleanExtra("aircast_usb_auto", false)
        val rawPcUrl = li.getStringExtra("aircast_pc_url").orEmpty().trim()
        if (!autoFlag && rawPcUrl.isEmpty()) return
        val safePcUrl = if (rawPcUrl.startsWith("http://127.0.0.1:")) rawPcUrl else "http://127.0.0.1:3000"
        pendingUsbPcUrl = safePcUrl
        usbAdbAutoActive = true
        usbConnected = true
        if (usbDeviceName.isEmpty()) usbDeviceName = "PC USB"
        runOnUiThread {
            try {
                window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                applyImmersiveFullscreen(true)
            } catch (_: Throwable) {
            }
            val wv = webView ?: return@runOnUiThread
            val detail = JSONObject()
                .put("auto", true)
                .put("pcUrl", safePcUrl)
                .put("transport", "usb-adb")
                .toString()
            val js = "window.dispatchEvent(new CustomEvent('aircast:usb-adb-auto', { detail: \$detail }));"
            try {
                wv.evaluateJavascript(js, null)
            } catch (_: Throwable) {
            }
        }
    }

    private fun handleUsbCommand(cmd: String, pin: String, pcUrl: String) {
        val safePc = if (pcUrl.startsWith("http://127.0.0.1:")) pcUrl else pendingUsbPcUrl.ifEmpty { "http://127.0.0.1:3000" }
        when (cmd) {
            "stop-cast" -> {
                try {
                    val stopIntent = Intent(this, ScreenCaptureService::class.java).apply {
                        action = ScreenCaptureService.ACTION_STOP
                    }
                    startService(stopIntent)
                } catch (_: Throwable) {
                }
            }
            "start-cast" -> {
                if (safePc.isNotEmpty()) pendingUsbPcUrl = safePc
                usbAdbAutoActive = true
            }
        }
        val wv = webView ?: return
        val detail = JSONObject()
            .put("cmd", cmd)
            .put("pin", pin)
            .put("pcUrl", safePc)
            .put("transport", "usb-adb")
            .toString()
        val js = "window.dispatchEvent(new CustomEvent('aircast:usb-command', { detail: \$detail }));"
        try {
            wv.evaluateJavascript(js, null)
        } catch (_: Throwable) {
        }
    }

    private fun dispatchNativeCastState(state: String, message: String) {
        val wv = webView ?: return
        val detail = JSONObject()
            .put("state", state)
            .put("message", message)
            .put("pin", ScreenCaptureService.activePin.ifEmpty { pendingCastPin })
            .put("target", ScreenCaptureService.activeTarget.ifEmpty { pendingCastServerUrl })
            .toString()
        val js = "window.dispatchEvent(new CustomEvent('aircast:native-cast-state', { detail: \$detail }));"
        try {
            wv.evaluateJavascript(js, null)
        } catch (_: Throwable) {
        }
    }

    private fun openMediaProjectionIntent() {
        try {
            val pm = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
            screenCaptureLauncher.launch(pm.createScreenCaptureIntent())
        } catch (e: Throwable) {
            dispatchNativeCastState("error", e.localizedMessage ?: "Unable to request screen capture")
        }
    }

    private fun launchMediaProjectionPrompt(
        serverUrl: String,
        pin: String,
        senderName: String,
        quality: String
    ): Boolean {
        return try {
            pendingCastServerUrl = serverUrl.trim()
            pendingCastPin = pin.trim()
            pendingCastSenderName = senderName.trim().ifEmpty { Build.MODEL ?: "Android Phone" }
            pendingCastQuality = quality.trim().ifEmpty { "hd" }
            runOnUiThread {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
                    ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED
                ) {
                    try {
                        audioPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                    } catch (_: Throwable) {
                        openMediaProjectionIntent()
                    }
                } else {
                    openMediaProjectionIntent()
                }
            }
            true
        } catch (_: Throwable) {
            false
        }
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.keyCode == KeyEvent.KEYCODE_DPAD_CENTER || event.keyCode == KeyEvent.KEYCODE_ENTER) {
            return super.dispatchKeyEvent(event)
        }
        return super.dispatchKeyEvent(event)
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        val wv = webView
        if (wv != null && wv.canGoBack()) {
            wv.goBack()
        } else {
            super.onBackPressed()
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus && immersiveEnabled) {
            window.decorView.post { hideSystemBars() }
        }
    }

    private fun hideSystemBars() {
        immersiveEnabled = true
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                window.setDecorFitsSystemWindows(false)
                window.insetsController?.let { controller ->
                    controller.hide(WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars())
                    controller.systemBarsBehavior =
                        WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                }
            } else {
                @Suppress("DEPRECATION")
                window.decorView.systemUiVisibility = (
                    View.SYSTEM_UI_FLAG_FULLSCREEN
                        or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                )
            }
        } catch (_: Throwable) {
            // Safe fallback on OEM ROMs where insetsController is unavailable
        }
    }

    private fun showSystemBars() {
        immersiveEnabled = false
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                window.setDecorFitsSystemWindows(true)
                window.insetsController?.show(
                    WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars()
                )
            } else {
                @Suppress("DEPRECATION")
                window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_VISIBLE
            }
        } catch (_: Throwable) {
            // Safe fallback on OEM ROMs
        }
    }

    private fun applyImmersiveFullscreen(enabled: Boolean): Boolean {
        immersiveEnabled = enabled
        runOnUiThread {
            if (enabled) {
                hideSystemBars()
            } else {
                showSystemBars()
            }
        }
        return immersiveEnabled
    }

    private val usbReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            val action = intent?.action ?: return
            when (action) {
                "android.hardware.usb.action.USB_STATE" -> {
                    val connected = intent.getBooleanExtra("connected", false)
                    val rndis = intent.getBooleanExtra("rndis", false) ||
                        intent.getBooleanExtra("ncm", false)
                    usbConnected = connected
                    usbTethering = rndis
                    if (!connected && usbDeviceName == "PC USB") {
                        usbDeviceName = ""
                    } else if (connected && usbDeviceName.isEmpty()) {
                        usbDeviceName = "PC USB"
                    }
                    dispatchUsbState()
                }
                UsbManager.ACTION_USB_DEVICE_ATTACHED -> {
                    val device: UsbDevice? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        intent.getParcelableExtra(UsbManager.EXTRA_DEVICE, UsbDevice::class.java)
                    } else {
                        @Suppress("DEPRECATION")
                        intent.getParcelableExtra(UsbManager.EXTRA_DEVICE)
                    }
                    usbConnected = true
                    usbDeviceName = device?.productName?.takeIf { it.isNotBlank() }
                        ?: device?.manufacturerName?.takeIf { it.isNotBlank() }
                        ?: "USB Device"
                    dispatchUsbState()
                }
                UsbManager.ACTION_USB_DEVICE_DETACHED -> {
                    usbConnected = false
                    usbTethering = false
                    usbDeviceName = ""
                    dispatchUsbState()
                }
            }
        }
    }

    private fun registerUsbReceiver() {
        if (usbReceiverRegistered) return
        try {
            val filter = IntentFilter().apply {
                addAction("android.hardware.usb.action.USB_STATE")
                addAction(UsbManager.ACTION_USB_DEVICE_ATTACHED)
                addAction(UsbManager.ACTION_USB_DEVICE_DETACHED)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                registerReceiver(usbReceiver, filter, Context.RECEIVER_EXPORTED)
            } else {
                registerReceiver(usbReceiver, filter)
            }
            usbReceiverRegistered = true
        } catch (_: Throwable) {
            // Safe fallback on restricted ROMs
        }
    }

    private fun dispatchUsbState() {
        val wv = webView ?: return
        val detail = JSONObject()
            .put("connected", usbConnected)
            .put("tethering", usbTethering)
            .put("deviceName", usbDeviceName)
            .toString()
        val js = "window.dispatchEvent(new CustomEvent('aircast:usb-state', { detail: \$detail }));"
        runOnUiThread {
            try {
                wv.evaluateJavascript(js, null)
            } catch (_: Throwable) {
            }
        }
    }

    private fun saveAssetZipToDownloads(assetPath: String, fileName: String): Boolean {
        return try {
            val bytes = assets.open(assetPath).use { it.readBytes() }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val resolver = contentResolver
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, fileName)
                    put(MediaStore.Downloads.MIME_TYPE, "application/zip")
                    put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    ?: throw IllegalStateException("Unable to create Downloads entry")
                resolver.openOutputStream(uri)?.use { out ->
                    out.write(bytes)
                    out.flush()
                } ?: throw IllegalStateException("Unable to open Downloads stream")
                values.clear()
                values.put(MediaStore.Downloads.IS_PENDING, 0)
                resolver.update(uri, values, null, null)
            } else {
                @Suppress("DEPRECATION")
                val dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                if (!dir.exists()) dir.mkdirs()
                val targetFile = try {
                    val f = File(dir, fileName)
                    FileOutputStream(f).use { it.write(bytes) }
                    f
                } catch (_: Throwable) {
                    val fallbackDir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: filesDir
                    if (!fallbackDir.exists()) fallbackDir.mkdirs()
                    val f = File(fallbackDir, fileName)
                    FileOutputStream(f).use { it.write(bytes) }
                    f
                }
                if (!targetFile.exists()) return false
            }
            runOnUiThread {
                Toast.makeText(this, "Saved to Downloads: \$fileName", Toast.LENGTH_LONG).show()
            }
            true
        } catch (_: Throwable) {
            runOnUiThread {
                Toast.makeText(this, "Unable to save \$fileName", Toast.LENGTH_SHORT).show()
            }
            false
        }
    }

    override fun onDestroy() {
        if (usbReceiverRegistered) {
            try {
                unregisterReceiver(usbReceiver)
            } catch (_: Throwable) {
            }
            usbReceiverRegistered = false
        }
        ScreenCaptureService.stateListener = null
        webView?.destroy()
        webView = null
        lanDiscovery?.stop()
        lanDiscovery = null
        localServer?.stop()
        localServer = null
        super.onDestroy()
    }

    class AndroidTVBridge(private val activity: MainActivity) {
        @JavascriptInterface
        fun isAndroidApp(): Boolean = true

        @JavascriptInterface
        fun isAndroidTV(): Boolean {
            return try {
                val uiModeManager = activity.getSystemService(Context.UI_MODE_SERVICE) as UiModeManager
                uiModeManager.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun getDeviceName(): String {
            return listOf(Build.MANUFACTURER, Build.MODEL)
                .filter { it.isNotBlank() }
                .joinToString(" ")
                .ifBlank { "Android Device" }
        }

        @JavascriptInterface
        fun getLocalIpAddress(): String {
            return LocalLanServer.getLocalLanIps(activity.applicationContext).firstOrNull().orEmpty()
        }

        @JavascriptInterface
        fun getLocalServerPort(): Int {
            return activity.localServer?.port ?: 0
        }

        @JavascriptInterface
        fun isLocalServerRunning(): Boolean {
            return activity.localServer?.isRunning() == true
        }

        @JavascriptInterface
        fun canNativeScreenCast(): Boolean = true

        @JavascriptInterface
        fun isNativeScreenCasting(): Boolean {
            return ScreenCaptureService.isCapturing
        }

        @JavascriptInterface
        fun startNativeScreenCast(
            serverUrl: String,
            pin: String,
            senderName: String,
            quality: String
        ): Boolean {
            return activity.launchMediaProjectionPrompt(serverUrl, pin, senderName, quality)
        }

        @JavascriptInterface
        fun stopNativeScreenCast(): Boolean {
            return try {
                val stopIntent = Intent(activity, ScreenCaptureService::class.java).apply {
                    action = ScreenCaptureService.ACTION_STOP
                }
                activity.startService(stopIntent)
                true
            } catch (_: Throwable) {
                false
            }
        }

        @JavascriptInterface
        fun setCastVolume(volume: Int, muted: Boolean) {
            ScreenCaptureService.setVolume(volume, muted)
        }

        @JavascriptInterface
        fun updateDiscoveryInfo(name: String, deviceType: String, pin: String) {
            activity.lanDiscovery?.updateSelf(name, deviceType, pin)
            activity.localServer?.setFriendlyName(name)
        }

        @JavascriptInterface
        fun getDiscoveredPeersJson(): String {
            return activity.lanDiscovery?.getPeersJsonArray()?.toString() ?: "[]"
        }

        @JavascriptInterface
        fun closeApp() {
            activity.runOnUiThread {
                try {
                    activity.finish()
                } catch (_: Throwable) {
                }
            }
        }

        @JavascriptInterface
        fun setKeepScreenOn(enabled: Boolean) {
            activity.runOnUiThread {
                if (enabled) {
                    activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                } else {
                    activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                }
            }
        }

        @JavascriptInterface
        fun isImmersiveFullscreen(): Boolean {
            return activity.immersiveEnabled
        }

        @JavascriptInterface
        fun setImmersiveFullscreen(enabled: Boolean): Boolean {
            return activity.applyImmersiveFullscreen(enabled)
        }

        @JavascriptInterface
        fun toggleSystemBars(): Boolean {
            return activity.applyImmersiveFullscreen(!activity.immersiveEnabled)
        }

        @JavascriptInterface
        fun isUsbConnected(): Boolean {
            return activity.usbConnected
        }

        @JavascriptInterface
        fun getUsbDeviceName(): String {
            return activity.usbDeviceName
        }

        @JavascriptInterface
        fun getPendingUsbAutoJson(): String {
            return JSONObject()
                .put("auto", activity.usbAdbAutoActive)
                .put("pcUrl", activity.pendingUsbPcUrl)
                .toString()
        }

        @JavascriptInterface
        fun swapUsbToPc(pcUrl: String): Boolean {
            val base = if (pcUrl.startsWith("http://127.0.0.1:")) pcUrl.trimEnd('/') else activity.pendingUsbPcUrl.trimEnd('/').ifEmpty { "http://127.0.0.1:3000" }
            Thread({
                var conn: java.net.HttpURLConnection? = null
                try {
                    conn = (java.net.URL("\$base/api/usb/swap?dir=pc-to-tablet").openConnection() as java.net.HttpURLConnection).apply {
                        requestMethod = "POST"
                        connectTimeout = 1500
                        readTimeout = 1500
                    }
                    conn.responseCode
                } catch (_: Throwable) {
                } finally {
                    try { conn?.disconnect() } catch (_: Throwable) {}
                }
            }, "AirCast-UsbSwap").apply { isDaemon = true; start() }
            return true
        }

        @JavascriptInterface
        fun openUsbTetheringSettings(): Boolean {
            return try {
                val tetherIntent = Intent().apply {
                    setClassName("com.android.settings", "com.android.settings.TetherSettings")
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                activity.startActivity(tetherIntent)
                true
            } catch (_: Throwable) {
                try {
                    val wirelessFallback = Intent(Settings.ACTION_WIRELESS_SETTINGS).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    activity.startActivity(wirelessFallback)
                    true
                } catch (_: Throwable) {
                    false
                }
            }
        }

        @JavascriptInterface
        fun savePcUsbLauncherToDownloads(): Boolean {
            return activity.saveAssetZipToDownloads(
                "www/AirCast-PC-USB-Launcher.zip",
                "AirCast-PC-USB-Launcher.zip"
            )
        }

        @JavascriptInterface
        fun openSystemCastSettings(): Boolean {
            return try {
                val intent = Intent(Settings.ACTION_CAST_SETTINGS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                activity.startActivity(intent)
                true
            } catch (_: Exception) {
                try {
                    val fallback = Intent(Settings.ACTION_DISPLAY_SETTINGS).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    activity.startActivity(fallback)
                    true
                } catch (_: Exception) {
                    false
                }
            }
        }

        @JavascriptInterface
        fun openBluetoothSettings(): Boolean {
            return try {
                val intent = Intent(Settings.ACTION_BLUETOOTH_SETTINGS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                activity.startActivity(intent)
                true
            } catch (_: Throwable) {
                try {
                    val fallback = Intent(Settings.ACTION_WIRELESS_SETTINGS).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    activity.startActivity(fallback)
                    true
                } catch (_: Throwable) {
                    false
                }
            }
        }

        @JavascriptInterface
        fun getBondedBluetoothDevicesJson(): String {
            return try {
                if (Build.VERSION.SDK_INT >= 31 &&
                    ContextCompat.checkSelfPermission(
                        activity,
                        Manifest.permission.BLUETOOTH_CONNECT
                    ) != PackageManager.PERMISSION_GRANTED
                ) {
                    return "[]"
                }
                val mgr = activity.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
                val bonded = mgr?.adapter?.bondedDevices ?: emptySet()
                val arr = JSONArray()
                for (dev in bonded) {
                    val name = try {
                        dev.name?.trim().orEmpty()
                    } catch (_: SecurityException) {
                        ""
                    }
                    if (name.isNotEmpty()) {
                        arr.put(name)
                    }
                }
                arr.toString()
            } catch (_: Throwable) {
                "[]"
            }
        }
    }
}
`;
}

function generateLocalLanServerKt(config: AndroidProjectConfig): string {
  const pkg = config.packageId;
  return `package ${pkg}

import android.content.Context
import android.net.wifi.WifiManager
import android.text.format.Formatter
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.DatagramPacket
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.MulticastSocket
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.net.URL
import java.net.URLDecoder
import java.security.MessageDigest
import java.text.SimpleDateFormat
import java.util.Collections
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.ThreadFactory
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Zero-dependency embedded HTTP + RFC 6455 WebSocket signaling server.
 * Allows any device on the same Wi-Fi/hotspot to scan the receiver QR code,
 * load the AirCast web app directly from this device, and pair via PIN/WebRTC.
 */
class LocalLanServer(
    private val context: Context,
    private val preferredPort: Int = 3000
) {
    companion object {
        private const val WS_MAGIC_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
        private const val MAX_HEADER_BYTES = 32 * 1024
        private const val MAX_WS_PAYLOAD_BYTES = 1024 * 1024

        fun getLocalLanIps(context: Context): List<String> {
            val found = LinkedHashSet<String>()
            try {
                val interfaces = NetworkInterface.getNetworkInterfaces()
                if (interfaces != null) {
                    while (interfaces.hasMoreElements()) {
                        val iface = interfaces.nextElement()
                        if (!iface.isUp || iface.isLoopback) continue
                        val addrs = iface.inetAddresses
                        while (addrs.hasMoreElements()) {
                            val addr = addrs.nextElement()
                            if (!addr.isLoopbackAddress && addr is Inet4Address) {
                                val ip = addr.hostAddress ?: continue
                                if (ip != "0.0.0.0" && !ip.startsWith("127.")) {
                                    found.add(ip)
                                }
                            }
                        }
                    }
                }
            } catch (_: Exception) {
            }

            if (found.isEmpty()) {
                try {
                    @Suppress("DEPRECATION")
                    val wm = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
                    @Suppress("DEPRECATION")
                    val ipInt = wm?.connectionInfo?.ipAddress ?: 0
                    if (ipInt != 0) {
                        @Suppress("DEPRECATION")
                        val formatted = Formatter.formatIpAddress(ipInt)
                        if (formatted.isNotEmpty() && formatted != "0.0.0.0" && !formatted.startsWith("127.")) {
                            found.add(formatted)
                        }
                    }
                } catch (_: Exception) {
                }
            }

            return found.sortedBy { ip ->
                when {
                    ip.startsWith("192.168.") -> 0
                    ip.startsWith("10.") -> 1
                    isPrivate172(ip) -> 2
                    ip.startsWith("169.254.") -> 9
                    else -> 5
                }
            }
        }

        private fun isPrivate172(ip: String): Boolean {
            if (!ip.startsWith("172.")) return false
            val secondOctet = ip.split(".").getOrNull(1)?.toIntOrNull() ?: return false
            return secondOctet in 16..31
        }
    }

    private data class ClientMeta(val pin: String, val role: String)

    private class RoomEntry(
        val pin: String,
        val name: String,
        val receiver: WsClient,
        @Volatile var sender: WsClient?,
        val createdAt: Long,
        val deviceType: String
    )

    private class WsClient(
        val socket: Socket,
        private val output: OutputStream
    ) {
        private val sendLock = Any()

        @Volatile
        var closed: Boolean = false

        fun sendText(text: String): Boolean {
            return sendFrame(0x1, text.toByteArray(Charsets.UTF_8))
        }

        fun sendPong(payload: ByteArray): Boolean {
            return sendFrame(0xA, payload)
        }

        fun sendClose() {
            sendFrame(0x8, ByteArray(0))
            close()
        }

        private fun sendFrame(opcode: Int, payload: ByteArray): Boolean {
            if (closed) return false
            return try {
                val frame = ByteArrayOutputStream(payload.size + 10)
                frame.write(0x80 or (opcode and 0x0F))
                val len = payload.size
                when {
                    len <= 125 -> frame.write(len)
                    len <= 65535 -> {
                        frame.write(126)
                        frame.write((len shr 8) and 0xFF)
                        frame.write(len and 0xFF)
                    }
                    else -> {
                        frame.write(127)
                        val lenLong = len.toLong()
                        for (shift in 56 downTo 0 step 8) {
                            frame.write(((lenLong ushr shift) and 0xFFL).toInt())
                        }
                    }
                }
                if (payload.isNotEmpty()) {
                    frame.write(payload)
                }
                val bytes = frame.toByteArray()
                synchronized(sendLock) {
                    if (closed) return false
                    output.write(bytes)
                    output.flush()
                }
                true
            } catch (_: IOException) {
                close()
                false
            }
        }

        fun close() {
            closed = true
            try {
                socket.close()
            } catch (_: IOException) {
            }
        }
    }

    private class MirrorChannel {
        val lock = Object()
        @Volatile var seq: Long = 0L
        @Volatile var active: Boolean = false
        @Volatile var stopped: Boolean = false
        @Volatile var latestFrame: ByteArray? = null
        @Volatile var senderName: String = "Android Phone"
        @Volatile var lastFrameAt: Long = 0L

        val audioLock = Object()
        @Volatile var audioSeq: Long = 0L
        @Volatile var audioActive: Boolean = false
        @Volatile var audioSampleRate: Int = 44100
        @Volatile var audioChannels: Int = 2
        val audioQueue: java.util.ArrayDeque<Pair<Long, ByteArray>> = java.util.ArrayDeque(32)
    }

    private val running = AtomicBoolean(false)
    private var serverSocket: ServerSocket? = null
    private val allClients: MutableSet<WsClient> = Collections.newSetFromMap(ConcurrentHashMap())
    private val rooms = ConcurrentHashMap<String, RoomEntry>()
    private val mirrorChannels = ConcurrentHashMap<String, MirrorChannel>()
    private val stoppedByReceiverUntil = ConcurrentHashMap<String, Long>()
    private val clientMeta = ConcurrentHashMap<WsClient, ClientMeta>()
    private val executor = Executors.newCachedThreadPool(ThreadFactory { runnable ->
        Thread(runnable, "AirCast-LAN-Worker").apply { isDaemon = true }
    })

    private val dlnaUdn: String = UUID.randomUUID().toString()
    private val dlnaAvType = "urn:schemas-upnp-org:service:AVTransport:1"
    private val dlnaRcType = "urn:schemas-upnp-org:service:RenderingControl:1"
    private val dlnaCmType = "urn:schemas-upnp-org:service:ConnectionManager:1"
    private val dlnaDevType = "urn:schemas-upnp-org:device:MediaRenderer:1"
    private var ssdpSocket: MulticastSocket? = null
    private var dlnaMulticastLock: WifiManager.MulticastLock? = null

    @Volatile
    private var friendlyName: String = "AirCast Receiver"

    @Volatile
    private var dlnaUri: String = ""

    @Volatile
    private var dlnaMeta: String = ""

    @Volatile
    private var dlnaState: String = "STOPPED"

    @Volatile
    private var dlnaVolume: Int = 100

    @Volatile
    private var dlnaMute: Int = 0

    @Volatile
    var port: Int = preferredPort
        private set

    @Volatile
    var usbCommandListener: ((String, String, String) -> Unit)? = null

    fun setFriendlyName(name: String) {
        val clean = name.trim().take(48)
        if (clean.isEmpty()) return
        val changed = clean != friendlyName
        friendlyName = clean
        if (changed && running.get()) {
            executor.execute { sendSsdpNotify("ssdp:alive") }
        }
    }

    fun isRunning(): Boolean = running.get()

    fun start(): Boolean {
        if (running.get()) return true
        val candidatePorts = listOf(preferredPort, 3001, 8080, 8888, 0)
        var boundSocket: ServerSocket? = null
        for (candidate in candidatePorts) {
            try {
                val ss = ServerSocket()
                ss.reuseAddress = true
                ss.bind(InetSocketAddress(InetAddress.getByName("0.0.0.0"), candidate), 50)
                boundSocket = ss
                break
            } catch (_: IOException) {
            }
        }
        val ss = boundSocket ?: return false
        serverSocket = ss
        port = ss.localPort
        running.set(true)

        val acceptThread = Thread({
            while (running.get()) {
                try {
                    val socket = ss.accept()
                    executor.execute { handleConnection(socket) }
                } catch (_: IOException) {
                    if (!running.get()) break
                }
            }
        }, "AirCast-LAN-Accept").apply { isDaemon = true }
        acceptThread.start()
        startDlnaSsdp()
        return true
    }

    fun stop() {
        if (!running.getAndSet(false)) return
        stopDlnaSsdp()
        try {
            serverSocket?.close()
        } catch (_: IOException) {
        }
        serverSocket = null
        for (client in allClients) {
            client.close()
        }
        for (channel in mirrorChannels.values) {
            synchronized(channel.lock) {
                channel.active = false
                channel.stopped = true
                channel.lock.notifyAll()
            }
            synchronized(channel.audioLock) {
                channel.audioActive = false
                channel.stopped = true
                channel.audioLock.notifyAll()
            }
        }
        mirrorChannels.clear()
        allClients.clear()
        rooms.clear()
        clientMeta.clear()
        executor.shutdownNow()
    }

    private fun handleConnection(socket: Socket) {
        try {
            socket.tcpNoDelay = true
            try {
                socket.sendBufferSize = 256 * 1024
                socket.receiveBufferSize = 256 * 1024
            } catch (_: Throwable) {
            }
            socket.soTimeout = 15000
            val input = BufferedInputStream(socket.getInputStream(), 32 * 1024)
            val output = socket.getOutputStream()

            while (running.get()) {
                val headerText = readHttpHeaders(input) ?: break

                val lines = headerText.split("\\r\\n")
                val requestLine = lines.firstOrNull()?.split(" ") ?: break
                if (requestLine.size < 2) break

                val method = requestLine[0].uppercase(Locale.US)
                val fullTarget = requestLine[1]
                val rawPath = fullTarget.substringBefore("?")
                val queryParams = parseQueryParams(fullTarget.substringAfter("?", ""))
                val headers = HashMap<String, String>()
                for (i in 1 until lines.size) {
                    val line = lines[i]
                    val colon = line.indexOf(':')
                    if (colon > 0) {
                        val key = line.substring(0, colon).trim().lowercase(Locale.US)
                        val value = line.substring(colon + 1).trim()
                        headers[key] = value
                    }
                }

                val upgrade = headers["upgrade"]?.lowercase(Locale.US)
                if (rawPath == "/ws" && upgrade == "websocket") {
                    val wsKey = headers["sec-websocket-key"]
                    if (!wsKey.isNullOrBlank()) {
                        socket.soTimeout = 0
                        handleWebSocket(socket, input, output, wsKey)
                        return
                    }
                }

                if (rawPath == "/api/mirror/stream" && method == "GET") {
                    socket.soTimeout = 0
                    try {
                        socket.tcpNoDelay = true
                        socket.sendBufferSize = 256 * 1024
                    } catch (_: Throwable) {
                    }
                    handleMirrorStream(queryParams["pin"], queryParams["sid"], output)
                    break
                }

                if (rawPath == "/api/mirror/audio-stream" && method == "GET") {
                    socket.soTimeout = 0
                    try {
                        socket.tcpNoDelay = true
                        socket.sendBufferSize = 128 * 1024
                    } catch (_: Throwable) {
                    }
                    handleMirrorAudioStream(queryParams["pin"], queryParams["sid"], output)
                    break
                }

                val connHdr = headers["connection"]?.lowercase(Locale.US)
                val httpVer = requestLine.getOrNull(2).orEmpty()
                val wantKeepAlive = connHdr != "close" && (httpVer == "HTTP/1.1" || connHdr == "keep-alive")

                if (rawPath == "/api/mirror/frame" && method == "POST") {
                    val ok = handleMirrorFrameUpload(
                        queryParams["pin"],
                        queryParams["sid"],
                        queryParams["name"],
                        queryParams["ctrl"],
                        headers,
                        input,
                        output,
                        wantKeepAlive
                    )
                    if (!wantKeepAlive || !ok) break
                    continue
                }

                if (rawPath == "/api/mirror/audio" && method == "POST") {
                    val ok = handleMirrorAudioUpload(
                        queryParams["pin"],
                        queryParams["sid"],
                        queryParams["sr"],
                        queryParams["ch"],
                        headers,
                        input,
                        output,
                        wantKeepAlive
                    )
                    if (!wantKeepAlive || !ok) break
                    continue
                }

                if (rawPath == "/api/mirror/volume" && (method == "POST" || method == "GET")) {
                    handleMirrorVolume(queryParams["pin"], queryParams["volume"], queryParams["muted"], output)
                    break
                }

                if (rawPath == "/api/mirror/stop" && (method == "POST" || method == "GET")) {
                    dlnaState = "STOPPED"
                    handleMirrorStop(queryParams["pin"], queryParams["sid"], queryParams["by"], output)
                    break
                }

                if (rawPath == "/api/usb/command" && (method == "POST" || method == "GET")) {
                    val cmd = queryParams["cmd"].orEmpty().trim().take(32)
                    val pin = normalizePin(queryParams["pin"])
                    val rawPcUrl = queryParams["pcUrl"].orEmpty().trim().take(120)
                    val safePcUrl = if (rawPcUrl.startsWith("http://127.0.0.1:")) rawPcUrl else "http://127.0.0.1:3000"
                    if (cmd == "stop-cast") {
                        for (key in mirrorChannels.keys.toList()) {
                            val ch = mirrorChannels.remove(key)
                            if (ch != null) {
                                synchronized(ch.lock) {
                                    ch.active = false
                                    ch.stopped = true
                                    ch.lock.notifyAll()
                                }
                                synchronized(ch.audioLock) {
                                    ch.audioActive = false
                                    ch.stopped = true
                                    ch.audioQueue.clear()
                                    ch.audioLock.notifyAll()
                                }
                            }
                        }
                    }
                    if (cmd.isNotEmpty()) {
                        usbCommandListener?.invoke(cmd, pin, safePcUrl)
                        val cmdObj = JSONObject()
                            .put("type", "usb:command")
                            .put("action", cmd)
                            .put("pin", pin)
                            .put("url", safePcUrl)
                            .put("transport", "usb-adb")
                        val txt = cmdObj.toString()
                        for (c in allClients) {
                            c.sendText(txt)
                        }
                    }
                    sendJson(output, "200 OK", JSONObject().put("ok", true).put("cmd", cmd), true)
                    break
                }

                if (rawPath.startsWith("/dlna/")) {
                    handleDlnaRequest(method, rawPath, headers, input, output)
                    break
                }

                handleHttpRequest(method, rawPath, headers, output)
                break
            }
            socket.close()
        } catch (_: Throwable) {
            try {
                socket.close()
            } catch (_: IOException) {
            }
        }
    }

    private fun readHttpHeaders(input: InputStream): String? {
        val buffer = ByteArrayOutputStream(1024)
        var state = 0
        while (buffer.size() < MAX_HEADER_BYTES) {
            val b = input.read()
            if (b < 0) return null
            buffer.write(b)
            state = when {
                state == 0 && b == '\\r'.code -> 1
                state == 1 && b == '\\n'.code -> 2
                state == 2 && b == '\\r'.code -> 3
                state == 3 && b == '\\n'.code -> return buffer.toString("ISO-8859-1")
                b == '\\r'.code -> 1
                else -> 0
            }
        }
        return null
    }

    private fun handleHttpRequest(
        method: String,
        rawPath: String,
        headers: Map<String, String>,
        output: OutputStream
    ) {
        if (method == "OPTIONS") {
            sendHttpResponse(output, "204 No Content", "text/plain", ByteArray(0), includeBody = false, cors = true)
            return
        }

        if (method != "GET" && method != "HEAD") {
            sendJson(output, "405 Method Not Allowed", JSONObject().put("error", "Method not allowed"), method == "GET")
            return
        }

        val includeBody = method == "GET"
        when (rawPath) {
            "/api/health" -> {
                val json = JSONObject()
                    .put("ok", true)
                    .put("activeRooms", rooms.size)
                    .put("port", port)
                sendJson(output, "200 OK", json, includeBody)
                return
            }

            "/api/network-info" -> {
                val ips = getLocalLanIps(context)
                val hostHeader = headers["host"] ?: "127.0.0.1:\$port"
                val primaryOrigin = if (ips.isNotEmpty()) "http://\${ips[0]}:\$port" else "http://\$hostHeader"
                val json = JSONObject()
                    .put("port", port)
                    .put("ips", JSONArray(ips))
                    .put("primaryOrigin", primaryOrigin)
                    .put("requestOrigin", "http://\$hostHeader")
                    .put("activeReceivers", rooms.size)
                sendJson(output, "200 OK", json, includeBody)
                return
            }

            "/api/rooms" -> {
                val json = JSONObject().put("rooms", buildRoomsJsonArray())
                sendJson(output, "200 OK", json, includeBody)
                return
            }

            "/api/download/desktop-usb-launcher" -> {
                val zipBytes = readAssetBytes("www/AirCast-PC-USB-Launcher.zip")
                if (zipBytes == null) {
                    sendJson(output, "404 Not Found", JSONObject().put("error", "Launcher ZIP not bundled"), includeBody)
                    return
                }
                val header = buildString {
                    append("HTTP/1.1 200 OK\\r\\n")
                    append("Content-Type: application/zip\\r\\n")
                    append("Content-Disposition: attachment; filename=\\"AirCast-PC-USB-Launcher.zip\\"\\r\\n")
                    append("Content-Length: ").append(zipBytes.size).append("\\r\\n")
                    append("Cache-Control: no-cache\\r\\n")
                    append("Connection: close\\r\\n")
                    append("Access-Control-Allow-Origin: *\\r\\n")
                    append("\\r\\n")
                }
                output.write(header.toByteArray(Charsets.ISO_8859_1))
                if (includeBody) {
                    output.write(zipBytes)
                }
                output.flush()
                return
            }
        }

        val decodedPath = try {
            URLDecoder.decode(rawPath, "UTF-8")
        } catch (_: Exception) {
            rawPath
        }

        var relPath = decodedPath.trimStart('/')
        if (relPath.isEmpty()) {
            relPath = "index.html"
        }

        // Prevent path traversal outside assets/www
        if (relPath.contains("..") || relPath.contains("\\\\") || relPath.contains('\\u0000')) {
            sendHttpResponse(output, "403 Forbidden", "text/plain; charset=utf-8", "Forbidden".toByteArray(Charsets.UTF_8), includeBody)
            return
        }

        if (relPath == "favicon.ico") {
            val faviconBytes = readAssetBytes("www/favicon.ico") ?: readAssetBytes("www/icon.svg")
            if (faviconBytes != null) {
                val mime = if (readAssetBytes("www/favicon.ico") != null) "image/x-icon" else "image/svg+xml"
                sendHttpResponse(output, "200 OK", mime, faviconBytes, includeBody)
            } else {
                sendHttpResponse(output, "204 No Content", "text/plain", ByteArray(0), includeBody = false)
            }
            return
        }

        var assetPath = relPath
        var bytes = readAssetBytes("www/\$assetPath")
        if (bytes == null && !relPath.startsWith("api/") && !hasFileExtension(relPath)) {
            assetPath = "index.html"
            bytes = readAssetBytes("www/index.html")
        }

        if (bytes == null) {
            sendHttpResponse(output, "404 Not Found", "text/plain; charset=utf-8", "Not Found".toByteArray(Charsets.UTF_8), includeBody)
            return
        }

        val contentType = guessContentType(assetPath)
        val cacheControl = if (assetPath == "index.html" || assetPath.endsWith(".js") || assetPath.endsWith(".css")) {
            "no-cache"
        } else {
            "public, max-age=3600"
        }
        sendHttpResponse(output, "200 OK", contentType, bytes, includeBody, cacheControl = cacheControl)
    }

    private fun readAssetBytes(fullAssetPath: String): ByteArray? {
        return try {
            context.assets.open(fullAssetPath).use { it.readBytes() }
        } catch (_: IOException) {
            null
        }
    }

    private fun hasFileExtension(path: String): Boolean {
        val lastSegment = path.substringAfterLast('/')
        return lastSegment.contains('.')
    }

    private fun guessContentType(path: String): String {
        val lower = path.lowercase(Locale.US)
        return when {
            lower.endsWith(".html") -> "text/html; charset=utf-8"
            lower.endsWith(".js") || lower.endsWith(".mjs") -> "application/javascript; charset=utf-8"
            lower.endsWith(".css") -> "text/css; charset=utf-8"
            lower.endsWith(".json") -> "application/json; charset=utf-8"
            lower.endsWith(".webmanifest") -> "application/manifest+json; charset=utf-8"
            lower.endsWith(".svg") -> "image/svg+xml"
            lower.endsWith(".png") -> "image/png"
            lower.endsWith(".jpg") || lower.endsWith(".jpeg") -> "image/jpeg"
            lower.endsWith(".webp") -> "image/webp"
            lower.endsWith(".ico") -> "image/x-icon"
            lower.endsWith(".woff2") -> "font/woff2"
            lower.endsWith(".woff") -> "font/woff"
            lower.endsWith(".wasm") -> "application/wasm"
            else -> "application/octet-stream"
        }
    }

    private fun sendJson(
        output: OutputStream,
        status: String,
        json: JSONObject,
        includeBody: Boolean,
        keepAlive: Boolean = false
    ) {
        sendHttpResponse(
            output,
            status,
            "application/json; charset=utf-8",
            json.toString().toByteArray(Charsets.UTF_8),
            includeBody,
            cors = true,
            cacheControl = "no-store",
            keepAlive = keepAlive
        )
    }

    private fun sendHttpResponse(
        output: OutputStream,
        status: String,
        contentType: String,
        body: ByteArray,
        includeBody: Boolean,
        cors: Boolean = false,
        cacheControl: String = "no-cache",
        keepAlive: Boolean = false
    ) {
        val sb = StringBuilder()
        sb.append("HTTP/1.1 ").append(status).append("\\r\\n")
        sb.append("Content-Type: ").append(contentType).append("\\r\\n")
        sb.append("Content-Length: ").append(body.size).append("\\r\\n")
        sb.append("Cache-Control: ").append(cacheControl).append("\\r\\n")
        sb.append("Connection: ").append(if (keepAlive) "keep-alive" else "close").append("\\r\\n")
        if (cors) {
            sb.append("Access-Control-Allow-Origin: *\\r\\n")
            sb.append("Access-Control-Allow-Methods: GET, POST, HEAD, OPTIONS\\r\\n")
            sb.append("Access-Control-Allow-Headers: Content-Type\\r\\n")
            sb.append("Access-Control-Allow-Private-Network: true\\r\\n")
        }
        sb.append("\\r\\n")
        output.write(sb.toString().toByteArray(Charsets.ISO_8859_1))
        if (includeBody && body.isNotEmpty()) {
            output.write(body)
        }
        output.flush()
    }

    private fun handleWebSocket(
        socket: Socket,
        input: InputStream,
        output: OutputStream,
        wsKey: String
    ) {
        val md = MessageDigest.getInstance("SHA-1")
        val digest = md.digest((wsKey.trim() + WS_MAGIC_GUID).toByteArray(Charsets.UTF_8))
        val accept = Base64.encodeToString(digest, Base64.NO_WRAP)
        val handshake = buildString {
            append("HTTP/1.1 101 Switching Protocols\\r\\n")
            append("Upgrade: websocket\\r\\n")
            append("Connection: Upgrade\\r\\n")
            append("Sec-WebSocket-Accept: ").append(accept).append("\\r\\n")
            append("\\r\\n")
        }
        output.write(handshake.toByteArray(Charsets.ISO_8859_1))
        output.flush()

        val client = WsClient(socket, output)
        allClients.add(client)

        try {
            // Send active rooms list immediately upon connecting
            client.sendText(
                JSONObject()
                    .put("type", "rooms:list")
                    .put("rooms", buildRoomsJsonArray())
                    .toString()
            )

            val fragmentBuffer = ByteArrayOutputStream()
            var inTextMessage = false

            while (running.get() && !client.closed) {
                val b0 = input.read()
                if (b0 < 0) break
                val b1 = input.read()
                if (b1 < 0) break

                val fin = (b0 and 0x80) != 0
                val opcode = b0 and 0x0F
                val masked = (b1 and 0x80) != 0
                var payloadLen = (b1 and 0x7F).toLong()

                when (payloadLen) {
                    126L -> {
                        val ext = ByteArray(2)
                        if (!readExact(input, ext, 2)) return
                        payloadLen = (((ext[0].toInt() and 0xFF) shl 8) or (ext[1].toInt() and 0xFF)).toLong()
                    }
                    127L -> {
                        val ext = ByteArray(8)
                        if (!readExact(input, ext, 8)) return
                        var len = 0L
                        for (i in 0 until 8) {
                            len = (len shl 8) or (ext[i].toLong() and 0xFFL)
                        }
                        payloadLen = len
                    }
                }

                if (payloadLen < 0L || payloadLen > MAX_WS_PAYLOAD_BYTES.toLong()) {
                    client.sendClose()
                    return
                }

                val mask = if (masked) {
                    val m = ByteArray(4)
                    if (!readExact(input, m, 4)) return
                    m
                } else {
                    null
                }

                val lenInt = payloadLen.toInt()
                val payload = ByteArray(lenInt)
                if (lenInt > 0 && !readExact(input, payload, lenInt)) return
                if (mask != null) {
                    for (i in 0 until lenInt) {
                        payload[i] = (payload[i].toInt() xor mask[i % 4].toInt()).toByte()
                    }
                }

                when (opcode) {
                    0x8 -> {
                        client.sendClose()
                        return
                    }
                    0x9 -> client.sendPong(payload)
                    0xA -> { /* pong ignored */ }
                    0x1 -> {
                        fragmentBuffer.reset()
                        fragmentBuffer.write(payload)
                        inTextMessage = true
                        if (fin) {
                            val text = fragmentBuffer.toString("UTF-8")
                            fragmentBuffer.reset()
                            inTextMessage = false
                            handleWsMessage(client, text)
                        }
                    }
                    0x0 -> {
                        if (inTextMessage) {
                            if (fragmentBuffer.size() + payload.size > MAX_WS_PAYLOAD_BYTES) {
                                client.sendClose()
                                return
                            }
                            fragmentBuffer.write(payload)
                            if (fin) {
                                val text = fragmentBuffer.toString("UTF-8")
                                fragmentBuffer.reset()
                                inTextMessage = false
                                handleWsMessage(client, text)
                            }
                        }
                    }
                }
            }
        } catch (_: IOException) {
        } finally {
            cleanupClient(client)
        }
    }

    private fun readExact(input: InputStream, buffer: ByteArray, length: Int): Boolean {
        var offset = 0
        while (offset < length) {
            val read = input.read(buffer, offset, length - offset)
            if (read < 0) return false
            offset += read
        }
        return true
    }

    private fun handleWsMessage(client: WsClient, rawText: String) {
        val msg = try {
            JSONObject(rawText)
        } catch (_: Exception) {
            client.sendText(
                JSONObject()
                    .put("type", "error")
                    .put("message", "Invalid JSON payload")
                    .toString()
            )
            return
        }

        when (optNonEmptyString(msg, "type", "")) {
            "room:register" -> {
                val pin = normalizePin(msg.opt("pin"))
                if (pin.isEmpty()) {
                    client.sendText(
                        JSONObject()
                            .put("type", "error")
                            .put("message", "Invalid 6-digit PIN")
                            .toString()
                    )
                    return
                }

                val prev = clientMeta[client]
                if (prev != null && prev.role == "receiver" && prev.pin != pin) {
                    val oldRoom = rooms[prev.pin]
                    if (oldRoom != null && oldRoom.receiver === client) {
                        oldRoom.sender?.sendText(
                            JSONObject()
                                .put("type", "peer:left")
                                .put("role", "receiver")
                                .put("pin", prev.pin)
                                .toString()
                        )
                        rooms.remove(prev.pin)
                    }
                }

                val name = optNonEmptyString(msg, "name", "Android TV").take(48)
                val deviceType = optNonEmptyString(msg, "deviceType", "tv").take(16)
                rooms[pin] = RoomEntry(
                    pin = pin,
                    name = name,
                    receiver = client,
                    sender = null,
                    createdAt = System.currentTimeMillis(),
                    deviceType = deviceType
                )
                clientMeta[client] = ClientMeta(pin, "receiver")
                client.sendText(
                    JSONObject()
                        .put("type", "room:registered")
                        .put("pin", pin)
                        .put("name", name)
                        .toString()
                )
                broadcastRoomList()
            }

            "room:join" -> {
                val pin = normalizePin(msg.opt("pin"))
                val room = rooms[pin]
                if (room == null || room.receiver.closed) {
                    client.sendText(
                        JSONObject()
                            .put("type", "room:not-found")
                            .put("pin", pin)
                            .toString()
                    )
                    return
                }

                val previousSender = room.sender
                if (previousSender != null && previousSender !== client && !previousSender.closed) {
                    previousSender.sendText(
                        JSONObject()
                            .put("type", "peer:left")
                            .put("role", "replaced")
                            .put("pin", pin)
                            .toString()
                    )
                }

                room.sender = client
                clientMeta[client] = ClientMeta(pin, "sender")
                val senderName = optNonEmptyString(msg, "name", "Sender Device").take(48)
                client.sendText(
                    JSONObject()
                        .put("type", "room:joined")
                        .put("pin", pin)
                        .put("receiverName", room.name)
                        .toString()
                )
                room.receiver.sendText(
                    JSONObject()
                        .put("type", "peer:joined")
                        .put("role", "sender")
                        .put("name", senderName)
                        .put("pin", pin)
                        .toString()
                )
                broadcastRoomList()
            }

            "signal:offer", "signal:answer", "signal:ice" -> {
                val meta = clientMeta[client] ?: return
                val room = rooms[meta.pin] ?: return
                val target = if (meta.role == "sender") room.receiver else room.sender
                if (target != null && !target.closed) {
                    val out = JSONObject()
                        .put("type", optNonEmptyString(msg, "type", ""))
                        .put("pin", meta.pin)
                    if (msg.has("payload") && !msg.isNull("payload")) {
                        out.put("payload", msg.opt("payload"))
                    }
                    if (msg.has("senderName") && !msg.isNull("senderName")) {
                        out.put("senderName", msg.optString("senderName", "").take(48))
                    }
                    target.sendText(out.toString())
                }
            }

            "mirror:volume" -> {
                val meta = clientMeta[client] ?: return
                if (meta.role != "sender") return
                val room = rooms[meta.pin] ?: return
                val target = room.receiver ?: return
                if (!target.closed) {
                    val vol = msg.optDouble("volume", 100.0).toInt().coerceIn(0, 100)
                    val muted = msg.optBoolean("muted", false)
                    target.sendText(
                        JSONObject()
                            .put("type", "mirror:volume")
                            .put("pin", meta.pin)
                            .put("volume", vol)
                            .put("muted", muted)
                            .toString()
                    )
                }
            }

            "room:leave" -> {
                val meta = clientMeta[client] ?: return
                val room = rooms[meta.pin] ?: return
                if (meta.role == "sender" && room.sender === client) {
                    room.sender = null
                    room.receiver.sendText(
                        JSONObject()
                            .put("type", "peer:left")
                            .put("role", "sender")
                            .put("pin", meta.pin)
                            .toString()
                    )
                } else if (meta.role == "receiver" && room.receiver === client) {
                    room.sender?.sendText(
                        JSONObject()
                            .put("type", "peer:left")
                            .put("role", "receiver")
                            .put("pin", meta.pin)
                            .toString()
                    )
                    rooms.remove(meta.pin)
                }
                broadcastRoomList()
            }

            "ping" -> {
                client.sendText(
                    JSONObject()
                        .put("type", "pong")
                        .put("ts", System.currentTimeMillis())
                        .toString()
                )
            }
        }
    }

    private fun cleanupClient(client: WsClient) {
        allClients.remove(client)
        val meta = clientMeta.remove(client)
        client.close()
        if (meta == null) return
        val room = rooms[meta.pin] ?: return
        if (meta.role == "receiver" && room.receiver === client) {
            room.sender?.sendText(
                JSONObject()
                    .put("type", "peer:left")
                    .put("role", "receiver")
                    .put("pin", meta.pin)
                    .toString()
            )
            rooms.remove(meta.pin)
            broadcastRoomList()
        } else if (meta.role == "sender" && room.sender === client) {
            room.sender = null
            room.receiver.sendText(
                JSONObject()
                    .put("type", "peer:left")
                    .put("role", "sender")
                    .put("pin", meta.pin)
                    .toString()
            )
            broadcastRoomList()
        }
    }

    private fun broadcastRoomList() {
        val payload = JSONObject()
            .put("type", "rooms:list")
            .put("rooms", buildRoomsJsonArray())
            .toString()
        val dead = ArrayList<WsClient>()
        for (client in allClients) {
            if (!client.sendText(payload)) {
                dead.add(client)
            }
        }
        for (client in dead) {
            cleanupClient(client)
        }
    }

    private fun buildRoomsJsonArray(): JSONArray {
        val array = JSONArray()
        for (room in rooms.values) {
            if (room.receiver.closed) continue
            val busy = room.sender != null && room.sender?.closed == false
            array.put(
                JSONObject()
                    .put("pin", room.pin)
                    .put("name", room.name)
                    .put("busy", busy)
                    .put("deviceType", room.deviceType)
                    .put("createdAt", room.createdAt)
            )
        }
        return array
    }

    private fun parseQueryParams(query: String): Map<String, String> {
        if (query.isEmpty()) return emptyMap()
        val map = HashMap<String, String>()
        for (pair in query.split("&")) {
            if (pair.isEmpty()) continue
            val idx = pair.indexOf('=')
            val rawKey = if (idx >= 0) pair.substring(0, idx) else pair
            val rawVal = if (idx >= 0) pair.substring(idx + 1) else ""
            try {
                map[URLDecoder.decode(rawKey, "UTF-8")] = URLDecoder.decode(rawVal, "UTF-8")
            } catch (_: Exception) {
                map[rawKey] = rawVal
            }
        }
        return map
    }

    private fun normalizeSid(rawSid: String?): String {
        if (rawSid.isNullOrBlank()) return ""
        return rawSid.replace(Regex("[^a-zA-Z0-9_-]"), "").take(24)
    }

    private fun mirrorChannelKey(pin: String, sid: String): String {
        return if (sid.isNotEmpty()) "\$pin:\$sid" else pin
    }

    private fun handleMirrorFrameUpload(
        rawPin: String?,
        rawSid: String?,
        rawName: String?,
        rawCtrl: String?,
        headers: Map<String, String>,
        input: InputStream,
        output: OutputStream,
        keepAlive: Boolean
    ): Boolean {
        val pin = normalizePin(rawPin)
        if (pin.isEmpty()) {
            sendJson(output, "400 Bad Request", JSONObject().put("error", "Invalid PIN"), true, keepAlive = false)
            return false
        }
        val contentLength = headers["content-length"]?.toIntOrNull() ?: 0
        if (contentLength <= 0 || contentLength > 8 * 1024 * 1024) {
            sendJson(output, "400 Bad Request", JSONObject().put("error", "Invalid frame size"), true, keepAlive = false)
            return false
        }
        val frameBytes = ByteArray(contentLength)
        if (!readExact(input, frameBytes, contentLength)) {
            sendJson(output, "400 Bad Request", JSONObject().put("error", "Incomplete frame"), true, keepAlive = false)
            return false
        }

        val pausedUntil = stoppedByReceiverUntil[pin]
        if (pausedUntil != null && System.currentTimeMillis() < pausedUntil) {
            sendJson(output, "410 Gone", JSONObject().put("ok", false).put("stopped", true), true, keepAlive = false)
            return false
        }
        stoppedByReceiverUntil.remove(pin)

        val sid = normalizeSid(rawSid)
        val channelKey = mirrorChannelKey(pin, sid)
        val sidParam = if (sid.isNotEmpty()) "&sid=\$sid" else ""
        val senderName = rawName?.trim()?.take(48)?.ifEmpty { "Android Phone" } ?: "Android Phone"
        val channel = mirrorChannels.getOrPut(channelKey) { MirrorChannel() }
        val wasActive: Boolean
        synchronized(channel.lock) {
            wasActive = channel.active
            channel.active = true
            channel.senderName = senderName
            channel.latestFrame = frameBytes
            channel.lastFrameAt = System.currentTimeMillis()
            channel.seq = channel.seq + 1L
            channel.lock.notifyAll()
        }

        if (!wasActive) {
            val room = rooms[pin]
            val safeCtrl = rawCtrl?.trim().orEmpty().take(160)
                .takeIf { it.startsWith("http://") && !it.contains(" ") }
            val startedObj = JSONObject()
                .put("type", "mirror:started")
                .put("pin", pin)
                .put("senderName", senderName)
                .put("streamUrl", "/api/mirror/stream?pin=\$pin\$sidParam")
                .put("audioUrl", "/api/mirror/audio-stream?pin=\$pin\$sidParam")
                .put("hasAudio", true)
                .put("sampleRate", channel.audioSampleRate)
                .put("channels", channel.audioChannels)
            if (sid.isNotEmpty()) {
                startedObj.put("senderId", sid)
            }
            if (!safeCtrl.isNullOrEmpty()) {
                startedObj.put("controlUrl", safeCtrl)
                if (safeCtrl.startsWith("http://127.0.0.1:")) {
                    startedObj.put("transport", "usb-adb")
                }
            }
            room?.receiver?.sendText(startedObj.toString())
        }

        sendJson(output, "200 OK", JSONObject().put("ok", true), true, keepAlive = keepAlive)
        return true
    }

    private fun handleMirrorAudioUpload(
        rawPin: String?,
        rawSid: String?,
        rawSr: String?,
        rawCh: String?,
        headers: Map<String, String>,
        input: InputStream,
        output: OutputStream,
        keepAlive: Boolean
    ): Boolean {
        val pin = normalizePin(rawPin)
        if (pin.isEmpty()) {
            sendJson(output, "400 Bad Request", JSONObject().put("error", "Invalid PIN"), true, keepAlive = false)
            return false
        }
        val contentLength = headers["content-length"]?.toIntOrNull() ?: 0
        if (contentLength <= 0 || contentLength > 512 * 1024) {
            sendJson(output, "400 Bad Request", JSONObject().put("error", "Invalid audio size"), true, keepAlive = false)
            return false
        }
        val pcmBytes = ByteArray(contentLength)
        if (!readExact(input, pcmBytes, contentLength)) {
            sendJson(output, "400 Bad Request", JSONObject().put("error", "Incomplete audio"), true, keepAlive = false)
            return false
        }

        val pausedUntil = stoppedByReceiverUntil[pin]
        if (pausedUntil != null && System.currentTimeMillis() < pausedUntil) {
            sendJson(output, "410 Gone", JSONObject().put("ok", false).put("stopped", true), true, keepAlive = false)
            return false
        }

        val sr = rawSr?.toIntOrNull() ?: 44100
        val validSr = if (sr == 48000 || sr == 44100 || sr == 24000 || sr == 16000) sr else 44100
        val ch = if (rawCh?.toIntOrNull() == 1) 1 else 2

        val sid = normalizeSid(rawSid)
        val channelKey = mirrorChannelKey(pin, sid)
        val sidParam = if (sid.isNotEmpty()) "&sid=\$sid" else ""
        val channel = mirrorChannels.getOrPut(channelKey) { MirrorChannel() }
        val wasAudioActive: Boolean
        synchronized(channel.audioLock) {
            wasAudioActive = channel.audioActive
            channel.audioActive = true
            channel.audioSampleRate = validSr
            channel.audioChannels = ch
            val nextSeq = channel.audioSeq + 1L
            channel.audioSeq = nextSeq
            while (channel.audioQueue.size >= 32) {
                channel.audioQueue.removeFirst()
            }
            channel.audioQueue.addLast(Pair(nextSeq, pcmBytes))
            channel.audioLock.notifyAll()
        }

        if (!wasAudioActive) {
            val room = rooms[pin]
            val audioObj = JSONObject()
                .put("type", "mirror:audio-started")
                .put("pin", pin)
                .put("audioUrl", "/api/mirror/audio-stream?pin=\$pin\$sidParam&sr=\$validSr&ch=\$ch")
                .put("sampleRate", validSr)
                .put("channels", ch)
            if (sid.isNotEmpty()) {
                audioObj.put("senderId", sid)
            }
            room?.receiver?.sendText(audioObj.toString())
        }

        sendJson(output, "200 OK", JSONObject().put("ok", true), true, keepAlive = keepAlive)
        return true
    }

    private fun handleMirrorStream(rawPin: String?, rawSid: String?, output: OutputStream) {
        val pin = normalizePin(rawPin)
        if (pin.isEmpty()) {
            sendJson(output, "400 Bad Request", JSONObject().put("error", "Invalid PIN"), true)
            return
        }
        val channelKey = mirrorChannelKey(pin, normalizeSid(rawSid))
        val channel = mirrorChannels.getOrPut(channelKey) { MirrorChannel() }
        val header = buildString {
            append("HTTP/1.1 200 OK\\r\\n")
            append("Content-Type: multipart/x-mixed-replace; boundary=aircastframe\\r\\n")
            append("Cache-Control: no-store, no-cache, must-revalidate\\r\\n")
            append("Pragma: no-cache\\r\\n")
            append("Connection: close\\r\\n")
            append("Access-Control-Allow-Origin: *\\r\\n")
            append("\\r\\n")
        }
        try {
            val bufferedOut = BufferedOutputStream(output, 128 * 1024)
            bufferedOut.write(header.toByteArray(Charsets.ISO_8859_1))
            bufferedOut.flush()

            var lastSeq = -1L
            while (running.get()) {
                var frame: ByteArray? = null
                synchronized(channel.lock) {
                    if (channel.seq == lastSeq) {
                        try {
                            channel.lock.wait(2500L)
                        } catch (_: InterruptedException) {
                            return
                        }
                    }
                    if (!channel.active && lastSeq >= 0L) {
                        return
                    }
                    if (channel.seq != lastSeq) {
                        lastSeq = channel.seq
                        frame = channel.latestFrame
                    }
                }
                val bytes = frame
                if (bytes != null && bytes.isNotEmpty()) {
                    val partHeader = "--aircastframe\\r\\nContent-Type: image/jpeg\\r\\nContent-Length: \${bytes.size}\\r\\n\\r\\n".toByteArray(Charsets.ISO_8859_1)
                    val crlf = "\\r\\n".toByteArray(Charsets.ISO_8859_1)
                    bufferedOut.write(partHeader)
                    bufferedOut.write(bytes)
                    bufferedOut.write(crlf)
                    bufferedOut.flush()
                }
            }
        } catch (_: IOException) {
        }
    }

    private fun handleMirrorAudioStream(rawPin: String?, rawSid: String?, output: OutputStream) {
        val pin = normalizePin(rawPin)
        if (pin.isEmpty()) {
            sendJson(output, "400 Bad Request", JSONObject().put("error", "Invalid PIN"), true)
            return
        }
        val channelKey = mirrorChannelKey(pin, normalizeSid(rawSid))
        val channel = mirrorChannels.getOrPut(channelKey) { MirrorChannel() }
        val header = buildString {
            append("HTTP/1.1 200 OK\\r\\n")
            append("Content-Type: application/octet-stream\\r\\n")
            append("Cache-Control: no-store, no-cache, must-revalidate\\r\\n")
            append("Pragma: no-cache\\r\\n")
            append("Connection: close\\r\\n")
            append("X-Audio-Sample-Rate: ").append(channel.audioSampleRate).append("\\r\\n")
            append("X-Audio-Channels: ").append(channel.audioChannels).append("\\r\\n")
            append("Access-Control-Allow-Origin: *\\r\\n")
            append("Access-Control-Expose-Headers: X-Audio-Sample-Rate, X-Audio-Channels\\r\\n")
            append("\\r\\n")
        }
        try {
            output.write(header.toByteArray(Charsets.ISO_8859_1))
            output.flush()

            var lastSeq: Long
            synchronized(channel.audioLock) {
                lastSeq = if (channel.audioQueue.size > 4) {
                    channel.audioQueue.elementAt(channel.audioQueue.size - 4).first - 1L
                } else {
                    channel.audioSeq - channel.audioQueue.size
                }
            }
            val pending = ArrayList<ByteArray>(8)
            while (running.get()) {
                pending.clear()
                synchronized(channel.audioLock) {
                    if (channel.audioSeq <= lastSeq && !channel.stopped) {
                        try {
                            channel.audioLock.wait(1200L)
                        } catch (_: InterruptedException) {
                            return
                        }
                    }
                    if (channel.stopped) {
                        return
                    }
                    if (!channel.active && !channel.audioActive && channel.audioSeq <= lastSeq) {
                        return
                    }
                    for (entry in channel.audioQueue) {
                        if (entry.first > lastSeq) {
                            pending.add(entry.second)
                            lastSeq = entry.first
                        }
                    }
                }
                if (pending.isNotEmpty()) {
                    for (bytes in pending) {
                        if (bytes.isNotEmpty()) {
                            output.write(bytes)
                        }
                    }
                    output.flush()
                }
            }
        } catch (_: IOException) {
        }
    }

    private fun handleMirrorVolume(
        rawPin: String?,
        rawVolume: String?,
        rawMuted: String?,
        output: OutputStream
    ) {
        val pin = normalizePin(rawPin)
        if (pin.isEmpty()) {
            sendJson(output, "400 Bad Request", JSONObject().put("error", "Invalid PIN"), true)
            return
        }
        val volume = (rawVolume?.toDoubleOrNull()?.toInt() ?: 100).coerceIn(0, 100)
        val muted = rawMuted == "1" || rawMuted.equals("true", ignoreCase = true)
        val room = rooms[pin]
        room?.receiver?.sendText(
            JSONObject()
                .put("type", "mirror:volume")
                .put("pin", pin)
                .put("volume", volume)
                .put("muted", muted)
                .toString()
        )
        sendJson(
            output,
            "200 OK",
            JSONObject().put("ok", true).put("volume", volume).put("muted", muted),
            true
        )
    }

    private fun handleMirrorStop(rawPin: String?, rawSid: String?, rawBy: String?, output: OutputStream) {
        val pin = normalizePin(rawPin)
        if (pin.isNotEmpty()) {
            val sid = normalizeSid(rawSid)
            if (rawBy == "receiver" && sid.isEmpty()) {
                stoppedByReceiverUntil[pin] = System.currentTimeMillis() + 2500L
            } else if (sid.isEmpty()) {
                stoppedByReceiverUntil.remove(pin)
            }
            val keysToRemove = if (sid.isNotEmpty()) {
                listOf(mirrorChannelKey(pin, sid))
            } else {
                mirrorChannels.keys.filter { it == pin || it.startsWith("\$pin:") }
            }
            for (key in keysToRemove) {
                val channel = mirrorChannels.remove(key)
                if (channel != null) {
                    synchronized(channel.lock) {
                        channel.active = false
                        channel.stopped = true
                        channel.latestFrame = null
                        channel.lock.notifyAll()
                    }
                    synchronized(channel.audioLock) {
                        channel.audioActive = false
                        channel.stopped = true
                        channel.audioQueue.clear()
                        channel.audioLock.notifyAll()
                    }
                }
            }
            val room = rooms[pin]
            val stopObj = JSONObject()
                .put("type", "mirror:stopped")
                .put("pin", pin)
            if (sid.isNotEmpty()) {
                stopObj.put("senderId", sid)
            }
            room?.receiver?.sendText(stopObj.toString())
        }
        sendJson(output, "200 OK", JSONObject().put("ok", true), true)
    }

    private fun normalizePin(raw: Any?): String {
        val digits = (raw?.toString() ?: "").filter { it.isDigit() }.take(6)
        if (digits.length != 6) return ""
        return "\${digits.substring(0, 3)}-\${digits.substring(3, 6)}"
    }

    private fun optNonEmptyString(obj: JSONObject, key: String, fallback: String): String {
        if (!obj.has(key) || obj.isNull(key)) return fallback
        val value = obj.optString(key, "").trim()
        return if (value.isEmpty()) fallback else value
    }

    private fun broadcastEvent(obj: JSONObject) {
        val text = obj.toString()
        for (client in allClients) {
            if (!client.closed) {
                client.sendText(text)
            }
        }
    }

    private fun escapeXml(raw: String): String {
        return raw
            .replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace("\\"", "&quot;")
            .replace("'", "&apos;")
    }

    private fun unescapeXml(raw: String): String {
        return raw
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&quot;", "\\"")
            .replace("&apos;", "'")
            .replace("&#39;", "'")
            .replace("&amp;", "&")
    }

    private fun extractXmlTag(xml: String, tagName: String): String {
        val regex = Regex("<(?:[a-zA-Z0-9_-]+:)?\$tagName[^>]*>([\\\\s\\\\S]*?)</(?:[a-zA-Z0-9_-]+:)?\$tagName>", RegexOption.IGNORE_CASE)
        return regex.find(xml)?.groupValues?.getOrNull(1)?.trim().orEmpty()
    }

    private fun isAllowedMediaUrl(raw: String): Boolean {
        return try {
            val u = URL(raw.trim())
            u.protocol == "http" || u.protocol == "https"
        } catch (_: Throwable) {
            false
        }
    }

    private fun detectMediaKind(url: String, metaXml: String): String {
        val cls = extractXmlTag(metaXml, "class").lowercase(Locale.US)
        if (cls.contains("imageitem")) return "image"
        if (cls.contains("audioitem")) return "audio"
        if (cls.contains("videoitem")) return "video"
        val clean = url.substringBefore("?").lowercase(Locale.US)
        if (clean.endsWith(".jpg") || clean.endsWith(".jpeg") || clean.endsWith(".png") || clean.endsWith(".webp") || clean.endsWith(".gif")) {
            return "image"
        }
        if (clean.endsWith(".mp3") || clean.endsWith(".wav") || clean.endsWith(".aac") || clean.endsWith(".flac") || clean.endsWith(".ogg") || clean.endsWith(".m4a")) {
            return "audio"
        }
        return "video"
    }

    private fun sendXml(output: OutputStream, status: String, xml: String, includeBody: Boolean = true) {
        val bytes = xml.toByteArray(Charsets.UTF_8)
        val sb = StringBuilder()
        sb.append("HTTP/1.1 ").append(status).append("\\r\\n")
        sb.append("Content-Type: text/xml; charset=\\"utf-8\\"\\r\\n")
        sb.append("Content-Length: ").append(bytes.size).append("\\r\\n")
        sb.append("Cache-Control: no-cache\\r\\n")
        sb.append("Connection: close\\r\\n")
        sb.append("Access-Control-Allow-Origin: *\\r\\n")
        sb.append("Access-Control-Allow-Methods: GET, POST, OPTIONS, SUBSCRIBE, UNSUBSCRIBE\\r\\n")
        sb.append("Access-Control-Allow-Headers: Content-Type, SOAPACTION, SID, TIMEOUT, NT, CALLBACK\\r\\n")
        sb.append("\\r\\n")
        output.write(sb.toString().toByteArray(Charsets.ISO_8859_1))
        if (includeBody && bytes.isNotEmpty()) {
            output.write(bytes)
        }
        output.flush()
    }

    private fun soapEnvelope(serviceType: String, actionName: String, innerXml: String): String {
        return "<?xml version=\\"1.0\\" encoding=\\"utf-8\\"?>" +
            "<s:Envelope xmlns:s=\\"http://schemas.xmlsoap.org/soap/envelope/\\" s:encodingStyle=\\"http://schemas.xmlsoap.org/soap/encoding/\\">" +
            "<s:Body><u:\$actionName" + "Response xmlns:u=\\"\$serviceType\\">\$innerXml</u:\$actionName" + "Response></s:Body></s:Envelope>"
    }

    private fun handleDlnaRequest(
        method: String,
        rawPath: String,
        headers: Map<String, String>,
        input: InputStream,
        output: OutputStream
    ) {
        if (method == "OPTIONS") {
            sendXml(output, "204 No Content", "", includeBody = false)
            return
        }
        if (method == "SUBSCRIBE" || method == "UNSUBSCRIBE") {
            val sid = headers["sid"] ?: "uuid:\${UUID.randomUUID()}"
            val sb = StringBuilder()
            sb.append("HTTP/1.1 200 OK\\r\\n")
            sb.append("SID: ").append(sid).append("\\r\\n")
            sb.append("TIMEOUT: Second-1800\\r\\n")
            sb.append("Content-Length: 0\\r\\n")
            sb.append("Connection: close\\r\\n\\r\\n")
            output.write(sb.toString().toByteArray(Charsets.ISO_8859_1))
            output.flush()
            return
        }
        if (method == "GET" || method == "HEAD") {
            val includeBody = method == "GET"
            when (rawPath) {
                "/dlna/description.xml" -> {
                    val host = headers["host"] ?: "\${getLocalLanIps(context).firstOrNull() ?: "127.0.0.1"}:\$port"
                    val name = escapeXml(friendlyName)
                    val xml = buildString {
                        append("<?xml version=\\"1.0\\" encoding=\\"utf-8\\"?>")
                        append("<root xmlns=\\"urn:schemas-upnp-org:device-1-0\\">")
                        append("<specVersion><major>1</major><minor>0</minor></specVersion>")
                        append("<URLBase>http://").append(escapeXml(host)).append("</URLBase>")
                        append("<device><deviceType>").append(dlnaDevType).append("</deviceType>")
                        append("<friendlyName>").append(name).append("</friendlyName>")
                        append("<manufacturer>AirCast</manufacturer>")
                        append("<modelName>AirCast DLNA Renderer</modelName>")
                        append("<UDN>uuid:").append(dlnaUdn).append("</UDN><serviceList>")
                        append("<service><serviceType>").append(dlnaAvType).append("</serviceType><serviceId>urn:upnp-org:serviceId:AVTransport</serviceId><SCPDURL>/dlna/AVTransport.xml</SCPDURL><controlURL>/dlna/AVTransport/control</controlURL><eventSubURL>/dlna/AVTransport/event</eventSubURL></service>")
                        append("<service><serviceType>").append(dlnaRcType).append("</serviceType><serviceId>urn:upnp-org:serviceId:RenderingControl</serviceId><SCPDURL>/dlna/RenderingControl.xml</SCPDURL><controlURL>/dlna/RenderingControl/control</controlURL><eventSubURL>/dlna/RenderingControl/event</eventSubURL></service>")
                        append("<service><serviceType>").append(dlnaCmType).append("</serviceType><serviceId>urn:upnp-org:serviceId:ConnectionManager</serviceId><SCPDURL>/dlna/ConnectionManager.xml</SCPDURL><controlURL>/dlna/ConnectionManager/control</controlURL><eventSubURL>/dlna/ConnectionManager/event</eventSubURL></service>")
                        append("</serviceList></device></root>")
                    }
                    sendXml(output, "200 OK", xml, includeBody)
                }
                "/dlna/AVTransport.xml" -> {
                    val xml = "<?xml version=\\"1.0\\" encoding=\\"utf-8\\"?><scpd xmlns=\\"urn:schemas-upnp-org:service-1-0\\"><specVersion><major>1</major><minor>0</minor></specVersion><actionList>" +
                        "<action><name>SetAVTransportURI</name><argumentList><argument><name>InstanceID</name><direction>in</direction><relatedStateVariable>A_ARG_TYPE_InstanceID</relatedStateVariable></argument><argument><name>CurrentURI</name><direction>in</direction><relatedStateVariable>AVTransportURI</relatedStateVariable></argument><argument><name>CurrentURIMetaData</name><direction>in</direction><relatedStateVariable>AVTransportURIMetaData</relatedStateVariable></argument></argumentList></action>" +
                        "<action><name>Play</name><argumentList><argument><name>InstanceID</name><direction>in</direction><relatedStateVariable>A_ARG_TYPE_InstanceID</relatedStateVariable></argument><argument><name>Speed</name><direction>in</direction><relatedStateVariable>TransportPlaySpeed</relatedStateVariable></argument></argumentList></action>" +
                        "<action><name>Pause</name><argumentList><argument><name>InstanceID</name><direction>in</direction><relatedStateVariable>A_ARG_TYPE_InstanceID</relatedStateVariable></argument></argumentList></action>" +
                        "<action><name>Stop</name><argumentList><argument><name>InstanceID</name><direction>in</direction><relatedStateVariable>A_ARG_TYPE_InstanceID</relatedStateVariable></argument></argumentList></action>" +
                        "<action><name>GetTransportInfo</name><argumentList><argument><name>InstanceID</name><direction>in</direction><relatedStateVariable>A_ARG_TYPE_InstanceID</relatedStateVariable></argument><argument><name>CurrentTransportState</name><direction>out</direction><relatedStateVariable>TransportState</relatedStateVariable></argument><argument><name>CurrentTransportStatus</name><direction>out</direction><relatedStateVariable>TransportStatus</relatedStateVariable></argument><argument><name>CurrentSpeed</name><direction>out</direction><relatedStateVariable>TransportPlaySpeed</relatedStateVariable></argument></argumentList></action>" +
                        "<action><name>GetPositionInfo</name><argumentList><argument><name>InstanceID</name><direction>in</direction><relatedStateVariable>A_ARG_TYPE_InstanceID</relatedStateVariable></argument><argument><name>TrackURI</name><direction>out</direction><relatedStateVariable>AVTransportURI</relatedStateVariable></argument></argumentList></action>" +
                        "</actionList><serviceStateTable>" +
                        "<stateVariable sendEvents=\\"no\\"><name>A_ARG_TYPE_InstanceID</name><dataType>ui4</dataType></stateVariable>" +
                        "<stateVariable sendEvents=\\"no\\"><name>AVTransportURI</name><dataType>string</dataType></stateVariable>" +
                        "<stateVariable sendEvents=\\"no\\"><name>AVTransportURIMetaData</name><dataType>string</dataType></stateVariable>" +
                        "<stateVariable sendEvents=\\"no\\"><name>TransportState</name><dataType>string</dataType></stateVariable>" +
                        "<stateVariable sendEvents=\\"no\\"><name>TransportStatus</name><dataType>string</dataType></stateVariable>" +
                        "<stateVariable sendEvents=\\"no\\"><name>TransportPlaySpeed</name><dataType>string</dataType></stateVariable>" +
                        "</serviceStateTable></scpd>"
                    sendXml(output, "200 OK", xml, includeBody)
                }
                "/dlna/RenderingControl.xml" -> {
                    val xml = "<?xml version=\\"1.0\\" encoding=\\"utf-8\\"?><scpd xmlns=\\"urn:schemas-upnp-org:service-1-0\\"><specVersion><major>1</major><minor>0</minor></specVersion><actionList>" +
                        "<action><name>GetVolume</name><argumentList><argument><name>InstanceID</name><direction>in</direction><relatedStateVariable>A_ARG_TYPE_InstanceID</relatedStateVariable></argument><argument><name>CurrentVolume</name><direction>out</direction><relatedStateVariable>Volume</relatedStateVariable></argument></argumentList></action>" +
                        "<action><name>SetVolume</name><argumentList><argument><name>InstanceID</name><direction>in</direction><relatedStateVariable>A_ARG_TYPE_InstanceID</relatedStateVariable></argument><argument><name>DesiredVolume</name><direction>in</direction><relatedStateVariable>Volume</relatedStateVariable></argument></argumentList></action>" +
                        "<action><name>GetMute</name><argumentList><argument><name>InstanceID</name><direction>in</direction><relatedStateVariable>A_ARG_TYPE_InstanceID</relatedStateVariable></argument><argument><name>CurrentMute</name><direction>out</direction><relatedStateVariable>Mute</relatedStateVariable></argument></argumentList></action>" +
                        "<action><name>SetMute</name><argumentList><argument><name>InstanceID</name><direction>in</direction><relatedStateVariable>A_ARG_TYPE_InstanceID</relatedStateVariable></argument><argument><name>DesiredMute</name><direction>in</direction><relatedStateVariable>Mute</relatedStateVariable></argument></argumentList></action>" +
                        "</actionList><serviceStateTable>" +
                        "<stateVariable sendEvents=\\"no\\"><name>A_ARG_TYPE_InstanceID</name><dataType>ui4</dataType></stateVariable>" +
                        "<stateVariable sendEvents=\\"no\\"><name>Volume</name><dataType>ui2</dataType></stateVariable>" +
                        "<stateVariable sendEvents=\\"no\\"><name>Mute</name><dataType>boolean</dataType></stateVariable>" +
                        "</serviceStateTable></scpd>"
                    sendXml(output, "200 OK", xml, includeBody)
                }
                "/dlna/ConnectionManager.xml" -> {
                    val xml = "<?xml version=\\"1.0\\" encoding=\\"utf-8\\"?><scpd xmlns=\\"urn:schemas-upnp-org:service-1-0\\"><specVersion><major>1</major><minor>0</minor></specVersion><actionList>" +
                        "<action><name>GetProtocolInfo</name><argumentList><argument><name>Source</name><direction>out</direction><relatedStateVariable>SourceProtocolInfo</relatedStateVariable></argument><argument><name>Sink</name><direction>out</direction><relatedStateVariable>SinkProtocolInfo</relatedStateVariable></argument></argumentList></action>" +
                        "</actionList><serviceStateTable>" +
                        "<stateVariable sendEvents=\\"no\\"><name>SourceProtocolInfo</name><dataType>string</dataType></stateVariable>" +
                        "<stateVariable sendEvents=\\"no\\"><name>SinkProtocolInfo</name><dataType>string</dataType></stateVariable>" +
                        "</serviceStateTable></scpd>"
                    sendXml(output, "200 OK", xml, includeBody)
                }
                else -> sendXml(output, "404 Not Found", "", includeBody = false)
            }
            return
        }
        if (method == "POST") {
            val contentLen = headers["content-length"]?.toIntOrNull() ?: 0
            if (contentLen < 0 || contentLen > 128 * 1024) {
                sendXml(output, "400 Bad Request", "", includeBody = false)
                return
            }
            val bodyBytes = ByteArray(contentLen)
            if (contentLen > 0 && !readExact(input, bodyBytes, contentLen)) {
                sendXml(output, "400 Bad Request", "", includeBody = false)
                return
            }
            val body = String(bodyBytes, Charsets.UTF_8)
            val soapHdr = headers["soapaction"].orEmpty().replace("\\"", "").replace("'", "")
            val action = if (soapHdr.contains("#")) soapHdr.substringAfter("#").trim() else ""
            when (rawPath) {
                "/dlna/AVTransport/control" -> {
                    when (action) {
                        "SetAVTransportURI" -> {
                            val uri = unescapeXml(extractXmlTag(body, "CurrentURI"))
                            val meta = unescapeXml(extractXmlTag(body, "CurrentURIMetaData"))
                            if (isAllowedMediaUrl(uri)) {
                                val kind = detectMediaKind(uri, meta)
                                val title = unescapeXml(extractXmlTag(meta, "title")).take(64).ifEmpty { "DLNA Cast" }
                                dlnaUri = uri
                                dlnaMeta = meta
                                dlnaState = "PLAYING"
                                broadcastEvent(
                                    JSONObject()
                                        .put("type", "dlna:play")
                                        .put("url", uri)
                                        .put("title", title)
                                        .put("mediaKind", kind)
                                        .put("senderName", title)
                                )
                            }
                            sendXml(output, "200 OK", soapEnvelope(dlnaAvType, "SetAVTransportURI", ""))
                        }
                        "Play" -> {
                            if (dlnaUri.isNotEmpty()) {
                                dlnaState = "PLAYING"
                                broadcastEvent(JSONObject().put("type", "dlna:control").put("action", "play"))
                            }
                            sendXml(output, "200 OK", soapEnvelope(dlnaAvType, "Play", ""))
                        }
                        "Pause" -> {
                            dlnaState = "PAUSED_PLAYBACK"
                            broadcastEvent(JSONObject().put("type", "dlna:control").put("action", "pause"))
                            sendXml(output, "200 OK", soapEnvelope(dlnaAvType, "Pause", ""))
                        }
                        "Stop" -> {
                            dlnaState = "STOPPED"
                            broadcastEvent(JSONObject().put("type", "dlna:control").put("action", "stop"))
                            sendXml(output, "200 OK", soapEnvelope(dlnaAvType, "Stop", ""))
                        }
                        "GetTransportInfo" -> sendXml(
                            output,
                            "200 OK",
                            soapEnvelope(
                                dlnaAvType,
                                "GetTransportInfo",
                                "<CurrentTransportState>\$dlnaState</CurrentTransportState><CurrentTransportStatus>OK</CurrentTransportStatus><CurrentSpeed>1</CurrentSpeed>"
                            )
                        )
                        "GetPositionInfo" -> sendXml(
                            output,
                            "200 OK",
                            soapEnvelope(
                                dlnaAvType,
                                "GetPositionInfo",
                                "<Track>\${if (dlnaUri.isNotEmpty()) 1 else 0}</Track><TrackDuration>00:00:00</TrackDuration><TrackURI>\${escapeXml(dlnaUri)}</TrackURI><RelTime>00:00:00</RelTime><AbsTime>00:00:00</AbsTime>"
                            )
                        )
                        "GetMediaInfo" -> sendXml(
                            output,
                            "200 OK",
                            soapEnvelope(
                                dlnaAvType,
                                "GetMediaInfo",
                                "<NrTracks>\${if (dlnaUri.isNotEmpty()) 1 else 0}</NrTracks><MediaDuration>00:00:00</MediaDuration><CurrentURI>\${escapeXml(dlnaUri)}</CurrentURI><CurrentURIMetaData>\${escapeXml(dlnaMeta)}</CurrentURIMetaData>"
                            )
                        )
                        else -> sendXml(output, "200 OK", soapEnvelope(dlnaAvType, action.ifEmpty { "Action" }, ""))
                    }
                }
                "/dlna/RenderingControl/control" -> {
                    when (action) {
                        "GetVolume" -> sendXml(output, "200 OK", soapEnvelope(dlnaRcType, "GetVolume", "<CurrentVolume>\$dlnaVolume</CurrentVolume>"))
                        "SetVolume" -> {
                            val v = extractXmlTag(body, "DesiredVolume").toIntOrNull()?.coerceIn(0, 100) ?: 100
                            dlnaVolume = v
                            broadcastEvent(JSONObject().put("type", "dlna:volume").put("volume", v))
                            sendXml(output, "200 OK", soapEnvelope(dlnaRcType, "SetVolume", ""))
                        }
                        "GetMute" -> sendXml(output, "200 OK", soapEnvelope(dlnaRcType, "GetMute", "<CurrentMute>\$dlnaMute</CurrentMute>"))
                        "SetMute" -> {
                            val raw = extractXmlTag(body, "DesiredMute").lowercase(Locale.US)
                            dlnaMute = if (raw == "1" || raw == "true") 1 else 0
                            broadcastEvent(JSONObject().put("type", "dlna:mute").put("muted", dlnaMute == 1))
                            sendXml(output, "200 OK", soapEnvelope(dlnaRcType, "SetMute", ""))
                        }
                        else -> sendXml(output, "200 OK", soapEnvelope(dlnaRcType, action.ifEmpty { "Action" }, ""))
                    }
                }
                "/dlna/ConnectionManager/control" -> {
                    when (action) {
                        "GetProtocolInfo" -> sendXml(
                            output,
                            "200 OK",
                            soapEnvelope(
                                dlnaCmType,
                                "GetProtocolInfo",
                                "<Source></Source><Sink>http-get:*:video/mp4:*,http-get:*:video/webm:*,http-get:*:video/*:*,http-get:*:image/jpeg:*,http-get:*:image/png:*,http-get:*:image/*:*,http-get:*:audio/mpeg:*,http-get:*:audio/*:*</Sink>"
                            )
                        )
                        "GetCurrentConnectionIDs" -> sendXml(output, "200 OK", soapEnvelope(dlnaCmType, "GetCurrentConnectionIDs", "<ConnectionIDs>0</ConnectionIDs>"))
                        else -> sendXml(output, "200 OK", soapEnvelope(dlnaCmType, action.ifEmpty { "Action" }, "<RcsID>0</RcsID><AVTransportID>0</AVTransportID><Status>OK</Status>"))
                    }
                }
                else -> sendXml(output, "404 Not Found", "", includeBody = false)
            }
            return
        }
        sendXml(output, "405 Method Not Allowed", "", includeBody = false)
    }

    private fun ssdpTargets(): List<Pair<String, String>> {
        return listOf(
            "upnp:rootdevice" to "uuid:\$dlnaUdn::upnp:rootdevice",
            "uuid:\$dlnaUdn" to "uuid:\$dlnaUdn",
            dlnaDevType to "uuid:\$dlnaUdn::\$dlnaDevType",
            dlnaAvType to "uuid:\$dlnaUdn::\$dlnaAvType",
            dlnaRcType to "uuid:\$dlnaUdn::\$dlnaRcType",
            dlnaCmType to "uuid:\$dlnaUdn::\$dlnaCmType"
        )
    }

    private fun sendSsdpNotify(nts: String) {
        val sock = ssdpSocket ?: return
        val ip = getLocalLanIps(context).firstOrNull() ?: return
        val loc = "http://\$ip:\$port/dlna/description.xml"
        val group = try {
            InetAddress.getByName("239.255.255.250")
        } catch (_: Throwable) {
            return
        }
        for ((nt, usn) in ssdpTargets()) {
            val msg = "NOTIFY * HTTP/1.1\\r\\nHOST: 239.255.255.250:1900\\r\\nCACHE-CONTROL: max-age=1800\\r\\nLOCATION: \$loc\\r\\nNT: \$nt\\r\\nNTS: \$nts\\r\\nUSN: \$usn\\r\\nSERVER: AirCast/1.1 UPnP/1.0 DLNA/1.5\\r\\n\\r\\n"
            val bytes = msg.toByteArray(Charsets.UTF_8)
            try {
                sock.send(DatagramPacket(bytes, bytes.size, group, 1900))
            } catch (_: Throwable) {
            }
        }
    }

    private fun startDlnaSsdp() {
        val listenThread = Thread({
            try {
                val wm = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
                val lock = wm?.createMulticastLock("AirCastDlnaLock")?.apply {
                    setReferenceCounted(false)
                    acquire()
                }
                dlnaMulticastLock = lock
                val socket = MulticastSocket(null).apply {
                    reuseAddress = true
                    bind(InetSocketAddress("0.0.0.0", 1900))
                    try {
                        joinGroup(InetAddress.getByName("239.255.255.250"))
                    } catch (_: Throwable) {
                    }
                    timeToLive = 4
                }
                ssdpSocket = socket
                sendSsdpNotify("ssdp:alive")
                val buf = ByteArray(2048)
                val dateFmt = SimpleDateFormat("EEE, dd MMM yyyy HH:mm:ss z", Locale.US).apply {
                    timeZone = TimeZone.getTimeZone("GMT")
                }
                while (running.get()) {
                    val pkt = DatagramPacket(buf, buf.size)
                    socket.receive(pkt)
                    val text = String(pkt.data, pkt.offset, pkt.length, Charsets.UTF_8)
                    if (!text.startsWith("M-SEARCH", ignoreCase = true)) continue
                    val stLine = text.split("\\r\\n").firstOrNull { it.startsWith("ST:", ignoreCase = true) } ?: continue
                    val st = stLine.substringAfter(":").trim()
                    val ip = getLocalLanIps(context).firstOrNull() ?: continue
                    val loc = "http://\$ip:\$port/dlna/description.xml"
                    val matched = if (st.equals("ssdp:all", ignoreCase = true)) {
                        ssdpTargets()
                    } else {
                        ssdpTargets().filter { it.first.equals(st, ignoreCase = true) }
                    }
                    if (matched.isEmpty()) continue
                    val dateStr = dateFmt.format(Date())
                    for ((nt, usn) in matched) {
                        val reply = "HTTP/1.1 200 OK\\r\\nCACHE-CONTROL: max-age=1800\\r\\nDATE: \$dateStr\\r\\nEXT:\\r\\nLOCATION: \$loc\\r\\nSERVER: AirCast/1.1 UPnP/1.0 DLNA/1.5\\r\\nST: \$nt\\r\\nUSN: \$usn\\r\\n\\r\\n"
                        val rb = reply.toByteArray(Charsets.UTF_8)
                        try {
                            socket.send(DatagramPacket(rb, rb.size, pkt.address, pkt.port))
                        } catch (_: Throwable) {
                        }
                    }
                }
            } catch (_: Throwable) {
            }
        }, "AirCast-DLNA-SSDP").apply { isDaemon = true }
        listenThread.start()

        val announceThread = Thread({
            while (running.get()) {
                try {
                    Thread.sleep(30000L)
                } catch (_: InterruptedException) {
                    break
                }
                if (running.get()) sendSsdpNotify("ssdp:alive")
            }
        }, "AirCast-DLNA-Announce").apply { isDaemon = true }
        announceThread.start()
    }

    private fun stopDlnaSsdp() {
        try {
            sendSsdpNotify("ssdp:byebye")
        } catch (_: Throwable) {
        }
        try {
            ssdpSocket?.close()
        } catch (_: Throwable) {
        }
        ssdpSocket = null
        try {
            dlnaMulticastLock?.release()
        } catch (_: Throwable) {
        }
        dlnaMulticastLock = null
    }
}
`;
}

function generateScreenCaptureServiceKt(config: AndroidProjectConfig): string {
  const pkg = config.packageId;
  return `package ${pkg}

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.PixelFormat
import android.graphics.Rect
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioPlaybackCaptureConfiguration
import android.media.AudioRecord
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.SystemClock
import android.util.DisplayMetrics
import android.view.WindowManager
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.InetSocketAddress
import java.net.Socket
import java.net.URL
import java.net.URLEncoder
import java.util.Locale
import java.util.UUID
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Native Android MediaProjection foreground service.
 * Streams crisp HD screen frames + internal device audio (Android 10+)
 * over persistent keep-alive TCP sockets for low latency on local Wi-Fi/Hotspot.
 */
class ScreenCaptureService : Service() {

    companion object {
        const val ACTION_START = "${pkg}.action.START_CAPTURE"
        const val ACTION_STOP = "${pkg}.action.STOP_CAPTURE"
        const val EXTRA_RESULT_CODE = "result_code"
        const val EXTRA_RESULT_DATA = "result_data"
        const val EXTRA_SERVER_URL = "server_url"
        const val EXTRA_PIN = "pin"
        const val EXTRA_SENDER_NAME = "sender_name"
        const val EXTRA_QUALITY = "quality"

        private const val CHANNEL_ID = "aircast_screen_mirror"
        private const val NOTIFICATION_ID = 3007
        private const val AUDIO_SAMPLE_RATE = 44100

        @Volatile
        var isCapturing: Boolean = false

        @Volatile
        var activePin: String = ""

        @Volatile
        var activeTarget: String = ""

        @Volatile
        var castVolume: Int = 100

        @Volatile
        var castMuted: Boolean = false

        fun setVolume(volume: Int, muted: Boolean) {
            castVolume = volume.coerceIn(0, 100)
            castMuted = muted
        }

        @Volatile
        var stateListener: ((String, String) -> Unit)? = null
    }

    /**
     * Lightweight persistent HTTP/1.1 keep-alive POST client for plain LAN HTTP URLs.
     * Avoids repeated TCP 3-way handshakes per video frame and audio packet.
     * Falls back transparently to HttpURLConnection for HTTPS endpoints.
     */
    private class FastHttpPoster(private val fullUrl: String, private val contentType: String) {
        private val parsedUrl = URL(fullUrl)
        private val isPlainHttp = parsedUrl.protocol.equals("http", ignoreCase = true)
        private val host = parsedUrl.host
        private val port = if (parsedUrl.port > 0) parsedUrl.port else 80
        private val pathAndQuery = buildString {
            append(if (parsedUrl.path.isNullOrEmpty()) "/" else parsedUrl.path)
            if (!parsedUrl.query.isNullOrEmpty()) {
                append('?').append(parsedUrl.query)
            }
        }
        private val hostHeader = if (port == 80) host else "\$host:\$port"

        private var socket: Socket? = null
        private var input: BufferedInputStream? = null
        private var output: OutputStream? = null

        @Volatile
        var lastStatusCode: Int = 0
            private set

        fun post(payload: ByteArray): Boolean {
            if (!isPlainHttp) return postViaHttpUrlConnection(payload)

            for (attempt in 0..1) {
                try {
                    val s = ensureSocket()
                    val out = output ?: throw IllegalStateException("No output")
                    val inp = input ?: throw IllegalStateException("No input")

                    val header = buildString(192) {
                        append("POST ").append(pathAndQuery).append(" HTTP/1.1\\r\\n")
                        append("Host: ").append(hostHeader).append("\\r\\n")
                        append("Content-Type: ").append(contentType).append("\\r\\n")
                        append("Content-Length: ").append(payload.size).append("\\r\\n")
                        append("Connection: keep-alive\\r\\n")
                        append("\\r\\n")
                    }
                    out.write(header.toByteArray(Charsets.ISO_8859_1))
                    out.write(payload)
                    out.flush()

                    val statusCode = readHttpResponse(inp)
                    lastStatusCode = statusCode
                    if (statusCode in 200..299) return true
                    close()
                    if (statusCode in 400..499) return false
                } catch (_: Throwable) {
                    lastStatusCode = 0
                    close()
                    if (attempt == 1) return false
                }
            }
            return false
        }

        private fun ensureSocket(): Socket {
            val current = socket
            if (current != null && !current.isClosed && current.isConnected) {
                return current
            }
            close()
            val s = Socket()
            s.tcpNoDelay = true
            try {
                s.sendBufferSize = 512 * 1024
                s.receiveBufferSize = 64 * 1024
                s.trafficClass = 0x10
            } catch (_: Throwable) {
            }
            s.soTimeout = 3500
            s.connect(InetSocketAddress(host, port), 2200)
            socket = s
            input = BufferedInputStream(s.getInputStream(), 8 * 1024)
            output = BufferedOutputStream(s.getOutputStream(), 128 * 1024)
            return s
        }

        private fun readHttpResponse(inp: InputStream): Int {
            val headerBuf = ByteArrayOutputStream(256)
            var state = 0
            while (headerBuf.size() < 8192) {
                val b = inp.read()
                if (b < 0) return -1
                headerBuf.write(b)
                state = when {
                    state == 0 && b == '\\r'.code -> 1
                    state == 1 && b == '\\n'.code -> 2
                    state == 2 && b == '\\r'.code -> 3
                    state == 3 && b == '\\n'.code -> break
                    b == '\\r'.code -> 1
                    else -> 0
                }
            }
            val headerText = headerBuf.toString("ISO-8859-1")
            val lines = headerText.split("\\r\\n")
            val statusLine = lines.firstOrNull().orEmpty()
            val parts = statusLine.split(" ")
            val code = parts.getOrNull(1)?.toIntOrNull() ?: -1

            var contentLen = 0
            var shouldClose = false
            for (i in 1 until lines.size) {
                val line = lines[i]
                val colon = line.indexOf(':')
                if (colon > 0) {
                    val key = line.substring(0, colon).trim().lowercase(Locale.US)
                    val value = line.substring(colon + 1).trim()
                    if (key == "content-length") {
                        contentLen = value.toIntOrNull() ?: 0
                    } else if (key == "connection" && value.lowercase(Locale.US) == "close") {
                        shouldClose = true
                    }
                }
            }

            if (contentLen > 0) {
                val discard = ByteArray(minOf(contentLen, 1024))
                var remaining = contentLen
                while (remaining > 0) {
                    val r = inp.read(discard, 0, minOf(remaining, discard.size))
                    if (r < 0) break
                    remaining -= r
                }
            }
            if (shouldClose) close()
            return code
        }

        private fun postViaHttpUrlConnection(payload: ByteArray): Boolean {
            var conn: HttpURLConnection? = null
            return try {
                conn = (URL(fullUrl).openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    doOutput = true
                    connectTimeout = 2500
                    readTimeout = 2500
                    setRequestProperty("Content-Type", contentType)
                    setFixedLengthStreamingMode(payload.size)
                }
                conn.outputStream.use { os ->
                    os.write(payload)
                    os.flush()
                }
                val code = conn.responseCode
                lastStatusCode = code
                code in 200..299
            } catch (_: Throwable) {
                lastStatusCode = 0
                false
            } finally {
                try {
                    conn?.disconnect()
                } catch (_: Throwable) {
                }
            }
        }

        fun close() {
            try {
                socket?.close()
            } catch (_: Throwable) {
            }
            socket = null
            input = null
            output = null
        }
    }

    private var mediaProjection: MediaProjection? = null
    private var virtualDisplay: VirtualDisplay? = null
    private var imageReader: ImageReader? = null
    private var captureThread: HandlerThread? = null
    private var captureHandler: Handler? = null
    private var senderThread: Thread? = null
    private var audioThread: Thread? = null
    private var audioUploadThread: Thread? = null
    private var audioRecord: AudioRecord? = null
    private var reusableRawBitmap: Bitmap? = null
    private var reusableCroppedBitmap: Bitmap? = null
    private var reusableCropCanvas: Canvas? = null
    private val reusableCropSrc = Rect()
    private val reusableCropDst = Rect()
    private val reusableJpegOut = ByteArrayOutputStream(96 * 1024)

    private val running = AtomicBoolean(false)
    private val latestFrame = AtomicReference<ByteArray?>(null)
    private val frameLock = Object()

    private var targetServerUrl: String = ""
    private var targetPin: String = ""
    private var sessionSid: String = ""
    private var senderName: String = "Android Phone"
    private var maxEdgePx: Int = 1920
    @Volatile private var jpegQuality: Int = 88
    @Volatile private var minFrameIntervalMs: Long = 16L
    private var autoQualityMode: Boolean = true
    private var lastFrameCapturedAt: Long = 0L

    private val projectionCallback = object : MediaProjection.Callback() {
        override fun onStop() {
            stopCaptureInternal(notifyServer = true, message = "Screen sharing stopped")
            stopSelf()
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopCaptureInternal(notifyServer = true, message = "Screen sharing stopped")
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_START -> {
                val resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, Activity.RESULT_CANCELED)
                val resultData: Intent? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    intent.getParcelableExtra(EXTRA_RESULT_DATA, Intent::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    intent.getParcelableExtra(EXTRA_RESULT_DATA)
                }
                val rawUrl = intent.getStringExtra(EXTRA_SERVER_URL).orEmpty()
                val rawPin = intent.getStringExtra(EXTRA_PIN).orEmpty()
                val rawName = intent.getStringExtra(EXTRA_SENDER_NAME).orEmpty()
                val rawQuality = intent.getStringExtra(EXTRA_QUALITY).orEmpty()

                if (resultCode != Activity.RESULT_OK || resultData == null) {
                    stateListener?.invoke("error", "Screen capture permission denied")
                    stopSelf()
                    return START_NOT_STICKY
                }

                startForegroundSafe(rawPin)
                configureQuality(rawQuality)
                targetServerUrl = normalizeServerUrl(rawUrl)
                targetPin = normalizePin(rawPin)
                sessionSid = UUID.randomUUID().toString().replace("-", "").take(6)
                senderName = rawName.trim().ifEmpty { Build.MODEL ?: "Android Phone" }

                if (targetServerUrl.isEmpty() || targetPin.isEmpty()) {
                    stateListener?.invoke("error", "Invalid receiver address")
                    stopCaptureInternal(notifyServer = false, message = "Invalid target")
                    stopSelf()
                    return START_NOT_STICKY
                }

                startCaptureInternal(resultCode, resultData)
            }
        }
        return START_NOT_STICKY
    }

    private fun startForegroundSafe(pin: String) {
        createNotificationChannel()
        val notification = buildNotification(pin)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Screen Mirroring",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Active AirCast screen and audio mirroring session"
            }
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(pin: String): Notification {
        val stopIntent = Intent(this, ScreenCaptureService::class.java).apply {
            action = ACTION_STOP
        }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0
        val stopPendingIntent = PendingIntent.getService(this, 1, stopIntent, flags)

        val openIntent = Intent(this, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        val openPendingIntent = PendingIntent.getActivity(this, 2, openIntent, flags)

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle("AirCast HD Mirroring Active")
            .setContentText(if (pin.isNotBlank()) "Casting video + audio to \$pin" else "Casting over Wi-Fi")
            .setOngoing(true)
            .setContentIntent(openPendingIntent)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Stop", stopPendingIntent)
            .build()
    }

    private fun configureQuality(preset: String) {
        when (preset) {
            "auto" -> {
                autoQualityMode = true
                val isUsbLoopback = targetServerUrl.startsWith("http://127.0.0.1:")
                maxEdgePx = if (isUsbLoopback) 3840 else 1920
                jpegQuality = if (isUsbLoopback) 92 else 82
                minFrameIntervalMs = 16L
            }
            "ultra" -> {
                autoQualityMode = false
                maxEdgePx = 3840
                jpegQuality = 92
                minFrameIntervalMs = 16L
            }
            "fast" -> {
                autoQualityMode = false
                maxEdgePx = 1280
                jpegQuality = 72
                minFrameIntervalMs = 16L
            }
            "saver" -> {
                autoQualityMode = false
                maxEdgePx = 854
                jpegQuality = 60
                minFrameIntervalMs = 28L
            }
            else -> {
                autoQualityMode = false
                maxEdgePx = 1920
                jpegQuality = 82
                minFrameIntervalMs = 16L
            }
        }
    }

    private fun startCaptureInternal(resultCode: Int, resultData: Intent) {
        stopCaptureInternal(notifyServer = false, message = "")
        try {
            val pm = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
            val projection = pm.getMediaProjection(resultCode, resultData)
            if (projection == null) {
                stateListener?.invoke("error", "Unable to acquire MediaProjection")
                stopSelf()
                return
            }
            mediaProjection = projection

            val thread = HandlerThread("AirCast-Capture").apply { start() }
            captureThread = thread
            val handler = Handler(thread.looper)
            captureHandler = handler

            // Required before createVirtualDisplay on Android 14+
            projection.registerCallback(projectionCallback, handler)

            val metrics = DisplayMetrics()
            val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
            @Suppress("DEPRECATION")
            wm.defaultDisplay.getRealMetrics(metrics)
            val srcW = metrics.widthPixels.coerceAtLeast(320)
            val srcH = metrics.heightPixels.coerceAtLeast(320)
            val scale = maxEdgePx.toFloat() / max(srcW, srcH).toFloat()
            val capW = if (scale < 1f) ((srcW * scale).roundToInt() and 1.inv()).coerceAtLeast(160) else (srcW and 1.inv())
            val capH = if (scale < 1f) ((srcH * scale).roundToInt() and 1.inv()).coerceAtLeast(160) else (srcH and 1.inv())
            val dpi = metrics.densityDpi.coerceAtLeast(160)

            val reader = ImageReader.newInstance(capW, capH, PixelFormat.RGBA_8888, 3)
            imageReader = reader
            reader.setOnImageAvailableListener({ r ->
                val image = try {
                    r.acquireLatestImage()
                } catch (_: Throwable) {
                    null
                } ?: return@setOnImageAvailableListener

                try {
                    val now = SystemClock.elapsedRealtime()
                    if (now - lastFrameCapturedAt < minFrameIntervalMs) {
                        return@setOnImageAvailableListener
                    }
                    lastFrameCapturedAt = now

                    val plane = image.planes[0]
                    val buffer = plane.buffer
                    val pixelStride = plane.pixelStride
                    val rowStride = plane.rowStride
                    val rowPadding = rowStride - pixelStride * image.width
                    val paddedWidth = image.width + (rowPadding / pixelStride)

                    var rawBitmap = reusableRawBitmap
                    if (rawBitmap == null || rawBitmap.isRecycled ||
                        rawBitmap.width != paddedWidth || rawBitmap.height != image.height
                    ) {
                        rawBitmap?.recycle()
                        rawBitmap = Bitmap.createBitmap(paddedWidth, image.height, Bitmap.Config.ARGB_8888)
                        reusableRawBitmap = rawBitmap
                    }
                    buffer.rewind()
                    rawBitmap.copyPixelsFromBuffer(buffer)

                    val frameBitmap = if (rowPadding > 0) {
                        var cropped = reusableCroppedBitmap
                        if (cropped == null || cropped.isRecycled ||
                            cropped.width != image.width || cropped.height != image.height
                        ) {
                            cropped?.recycle()
                            cropped = Bitmap.createBitmap(image.width, image.height, Bitmap.Config.ARGB_8888)
                            reusableCroppedBitmap = cropped
                            reusableCropCanvas = Canvas(cropped)
                        }
                        reusableCropSrc.set(0, 0, image.width, image.height)
                        reusableCropDst.set(0, 0, image.width, image.height)
                        reusableCropCanvas?.drawBitmap(rawBitmap, reusableCropSrc, reusableCropDst, null)
                        cropped
                    } else {
                        rawBitmap
                    }

                    reusableJpegOut.reset()
                    frameBitmap.compress(Bitmap.CompressFormat.JPEG, jpegQuality, reusableJpegOut)

                    latestFrame.set(reusableJpegOut.toByteArray())
                    synchronized(frameLock) {
                        frameLock.notifyAll()
                    }
                } catch (_: Throwable) {
                } finally {
                    try {
                        image.close()
                    } catch (_: Throwable) {
                    }
                }
            }, handler)

            virtualDisplay = projection.createVirtualDisplay(
                "AirCastMirror",
                capW,
                capH,
                dpi,
                DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
                reader.surface,
                null,
                handler
            )

            running.set(true)
            isCapturing = true
            activePin = targetPin
            activeTarget = targetServerUrl
            stateListener?.invoke("active", "Casting screen to \$targetPin")

            senderThread = Thread({ uploadLoop() }, "AirCast-FrameSender").apply {
                isDaemon = true
                priority = Thread.MAX_PRIORITY
                start()
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startAudioCaptureLoop(projection)
            }
        } catch (e: Throwable) {
            stateListener?.invoke("error", e.localizedMessage ?: "Screen capture failed to start")
            stopCaptureInternal(notifyServer = false, message = "")
            stopSelf()
        }
    }

    @SuppressLint("MissingPermission")
    private fun startAudioCaptureLoop(projection: MediaProjection) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            return
        }

        audioThread = Thread({
            var recorder: AudioRecord? = null
            var uploadThread: Thread? = null
            try {
                val captureConfig = AudioPlaybackCaptureConfiguration.Builder(projection)
                    .addMatchingUsage(AudioAttributes.USAGE_MEDIA)
                    .addMatchingUsage(AudioAttributes.USAGE_GAME)
                    .addMatchingUsage(AudioAttributes.USAGE_UNKNOWN)
                    .build()

                var channels = 2
                var channelMask = AudioFormat.CHANNEL_IN_STEREO
                var minBuf = AudioRecord.getMinBufferSize(
                    AUDIO_SAMPLE_RATE,
                    channelMask,
                    AudioFormat.ENCODING_PCM_16BIT
                )
                if (minBuf <= 0) {
                    channels = 1
                    channelMask = AudioFormat.CHANNEL_IN_MONO
                    minBuf = AudioRecord.getMinBufferSize(
                        AUDIO_SAMPLE_RATE,
                        channelMask,
                        AudioFormat.ENCODING_PCM_16BIT
                    )
                }
                if (minBuf <= 0) return@Thread

                val audioFormat = AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(AUDIO_SAMPLE_RATE)
                    .setChannelMask(channelMask)
                    .build()

                val bufSize = max(minBuf * 4, AUDIO_SAMPLE_RATE * channels * 2 / 4)
                recorder = AudioRecord.Builder()
                    .setAudioPlaybackCaptureConfig(captureConfig)
                    .setAudioFormat(audioFormat)
                    .setBufferSizeInBytes(bufSize)
                    .build()

                if (recorder.state != AudioRecord.STATE_INITIALIZED) {
                    recorder.release()
                    return@Thread
                }

                audioRecord = recorder
                recorder.startRecording()

                val encPin = URLEncoder.encode(targetPin, "UTF-8")
                val sidQuery = if (sessionSid.isNotEmpty()) "&sid=\${URLEncoder.encode(sessionSid, \"UTF-8\")}" else ""
                val audioEndpoint = "\$targetServerUrl/api/mirror/audio?pin=\$encPin\$sidQuery&sr=\$AUDIO_SAMPLE_RATE&ch=\$channels"
                val audioQueue = ArrayBlockingQueue<ByteArray>(16)

                uploadThread = Thread({
                    val poster = FastHttpPoster(audioEndpoint, "application/octet-stream")
                    try {
                        while (running.get()) {
                            val chunk = try {
                                audioQueue.poll(150L, TimeUnit.MILLISECONDS)
                            } catch (_: InterruptedException) {
                                break
                            } ?: continue
                            poster.post(chunk)
                        }
                    } finally {
                        poster.close()
                    }
                }, "AirCast-AudioUpload").apply {
                    isDaemon = true
                    priority = Thread.MAX_PRIORITY
                    start()
                }
                audioUploadThread = uploadThread

                val chunkBytes = if (channels == 2) 4096 else 2048
                val pcmBuf = ByteArray(chunkBytes)

                while (running.get()) {
                    val read = recorder.read(pcmBuf, 0, pcmBuf.size)
                    if (read > 0) {
                        val payload = if (read == pcmBuf.size) pcmBuf.copyOf() else pcmBuf.copyOfRange(0, read)
                        val muted = castMuted
                        val vol = castVolume
                        if (muted || vol <= 0) {
                            payload.fill(0)
                        } else if (vol < 100) {
                            val gain = vol / 100f
                            var idx = 0
                            while (idx + 1 < payload.size) {
                                val lo = payload[idx].toInt() and 0xFF
                                val hi = payload[idx + 1].toInt()
                                val sample = ((hi shl 8) or lo).toShort().toInt()
                                val scaled = (sample * gain).toInt().coerceIn(-32768, 32767)
                                payload[idx] = (scaled and 0xFF).toByte()
                                payload[idx + 1] = ((scaled shr 8) and 0xFF).toByte()
                                idx += 2
                            }
                        }
                        if (!audioQueue.offer(payload)) {
                            audioQueue.poll()
                            audioQueue.offer(payload)
                        }
                    } else if (read < 0) {
                        break
                    }
                }
            } catch (_: Throwable) {
                // Gracefully keep video casting even if OEM blocks internal audio capture
            } finally {
                uploadThread?.interrupt()
                if (audioUploadThread === uploadThread) audioUploadThread = null
                try {
                    recorder?.stop()
                } catch (_: Throwable) {
                }
                try {
                    recorder?.release()
                } catch (_: Throwable) {
                }
                if (audioRecord === recorder) audioRecord = null
            }
        }, "AirCast-AudioSender").apply {
            isDaemon = true
            priority = Thread.MAX_PRIORITY
            start()
        }
    }

    private fun uploadLoop() {
        val encodedPin = URLEncoder.encode(targetPin, "UTF-8")
        val encodedName = URLEncoder.encode(senderName, "UTF-8")
        val sidQuery = if (sessionSid.isNotEmpty()) "&sid=\${URLEncoder.encode(sessionSid, \"UTF-8\")}" else ""
        val endpoint = "\$targetServerUrl/api/mirror/frame?pin=\$encodedPin\$sidQuery&name=\$encodedName"
        val poster = FastHttpPoster(endpoint, "image/jpeg")
        var consecutiveFailures = 0
        var adaptiveTier = if (targetServerUrl.startsWith("http://127.0.0.1:")) 0 else 1
        var fastStreak = 0
        var slowStreak = 0

        try {
            while (running.get()) {
                var frame = latestFrame.getAndSet(null)
                if (frame == null) {
                    synchronized(frameLock) {
                        if (running.get() && latestFrame.get() == null) {
                            try {
                                frameLock.wait(500L)
                            } catch (_: InterruptedException) {
                                return
                            }
                        }
                    }
                    frame = latestFrame.getAndSet(null)
                    if (frame == null) continue
                }

                val postStartMs = SystemClock.elapsedRealtime()
                if (poster.post(frame)) {
                    consecutiveFailures = 0
                    if (autoQualityMode) {
                        val rttMs = SystemClock.elapsedRealtime() - postStartMs
                        if (rttMs > 65L) {
                            fastStreak = 0
                            slowStreak++
                            if (slowStreak >= 3 && adaptiveTier < 3) {
                                adaptiveTier++
                                slowStreak = 0
                                applyAdaptiveTier(adaptiveTier)
                            }
                        } else if (rttMs < 24L) {
                            slowStreak = 0
                            fastStreak++
                            if (fastStreak >= 18 && adaptiveTier > 0) {
                                adaptiveTier--
                                fastStreak = 0
                                applyAdaptiveTier(adaptiveTier)
                            }
                        } else {
                            slowStreak = 0
                            fastStreak = 0
                        }
                    }
                } else if (poster.lastStatusCode == 410) {
                    stateListener?.invoke("idle", "Receiver disconnected")
                    stopCaptureInternal(notifyServer = false, message = "Receiver disconnected")
                    stopSelf()
                    return
                } else {
                    consecutiveFailures++
                }

                if (consecutiveFailures >= 15) {
                    stateListener?.invoke("error", "Lost connection to receiver \$targetServerUrl")
                    stopCaptureInternal(notifyServer = false, message = "")
                    stopSelf()
                    return
                }
            }
        } finally {
            poster.close()
        }
    }

    private fun applyAdaptiveTier(tier: Int) {
        when (tier) {
            0 -> {
                jpegQuality = 92
                minFrameIntervalMs = 16L
            }
            1 -> {
                jpegQuality = 84
                minFrameIntervalMs = 16L
            }
            2 -> {
                jpegQuality = 74
                minFrameIntervalMs = 20L
            }
            else -> {
                jpegQuality = 64
                minFrameIntervalMs = 24L
            }
        }
    }

    private fun stopCaptureInternal(notifyServer: Boolean, message: String) {
        val wasRunning = running.getAndSet(false)
        synchronized(frameLock) {
            latestFrame.set(null)
            frameLock.notifyAll()
        }
        try {
            audioRecord?.stop()
        } catch (_: Throwable) {
        }
        try {
            audioRecord?.release()
        } catch (_: Throwable) {
        }
        audioRecord = null
        audioUploadThread?.interrupt()
        audioUploadThread = null
        audioThread?.interrupt()
        audioThread = null

        try {
            virtualDisplay?.release()
        } catch (_: Throwable) {
        }
        virtualDisplay = null

        try {
            imageReader?.close()
        } catch (_: Throwable) {
        }
        imageReader = null

        try {
            reusableRawBitmap?.recycle()
        } catch (_: Throwable) {
        }
        reusableRawBitmap = null

        try {
            reusableCroppedBitmap?.recycle()
        } catch (_: Throwable) {
        }
        reusableCroppedBitmap = null
        reusableCropCanvas = null

        val proj = mediaProjection
        mediaProjection = null
        if (proj != null) {
            try {
                proj.unregisterCallback(projectionCallback)
            } catch (_: Throwable) {
            }
            try {
                proj.stop()
            } catch (_: Throwable) {
            }
        }

        try {
            captureThread?.quitSafely()
        } catch (_: Throwable) {
        }
        captureThread = null
        captureHandler = null
        senderThread?.interrupt()
        senderThread = null

        val stopUrl = targetServerUrl
        val stopPin = targetPin
        val stopSid = sessionSid
        sessionSid = ""
        isCapturing = false
        activePin = ""
        activeTarget = ""

        if (notifyServer && stopUrl.isNotEmpty() && stopPin.isNotEmpty()) {
            Thread({
                var conn: HttpURLConnection? = null
                try {
                    val encPin = URLEncoder.encode(stopPin, "UTF-8")
                    val sidQuery = if (stopSid.isNotEmpty()) "&sid=\${URLEncoder.encode(stopSid, \"UTF-8\")}" else ""
                    conn = (URL("\$stopUrl/api/mirror/stop?pin=\$encPin\$sidQuery").openConnection() as HttpURLConnection).apply {
                        requestMethod = "POST"
                        connectTimeout = 2000
                        readTimeout = 2000
                    }
                    conn.responseCode
                } catch (_: Throwable) {
                } finally {
                    try {
                        conn?.disconnect()
                    } catch (_: Throwable) {
                    }
                }
            }, "AirCast-StopNotify").apply {
                isDaemon = true
                start()
            }
        }

        if (wasRunning && message.isNotEmpty()) {
            stateListener?.invoke("idle", message)
        }
    }

    override fun onDestroy() {
        stopCaptureInternal(notifyServer = true, message = "Screen sharing stopped")
        super.onDestroy()
    }

    private fun normalizeServerUrl(raw: String): String {
        val trimmed = raw.trim().trimEnd('/')
        if (trimmed.isEmpty()) return ""
        return if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
            trimmed
        } else {
            "http://\$trimmed"
        }
    }

    private fun normalizePin(raw: String): String {
        val digits = raw.filter { it.isDigit() }.take(6)
        if (digits.length != 6) return ""
        return "\${digits.substring(0, 3)}-\${digits.substring(3, 6)}"
    }
}
`;
}

function generateLanDiscoveryKt(config: AndroidProjectConfig): string {
  const pkg = config.packageId;
  return `package ${pkg}

import android.content.Context
import android.net.wifi.WifiManager
import org.json.JSONArray
import org.json.JSONObject
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Zero-dependency UDP broadcast peer discovery for local Wi-Fi/Hotspot.
 * Every device running AirCast announces itself every 1.5s on UDP 45678 and
 * lists all other active phones, tablets, Android TVs, and computers instantly.
 */
class LanDiscovery(
    private val context: Context,
    private val serverPort: Int,
    initialName: String,
    initialDeviceType: String
) {
    companion object {
        private const val DISCOVERY_PORT = 45678
        private const val BEACON_INTERVAL_MS = 1500L
        private const val PEER_TTL_MS = 6500L
    }

    private data class PeerEntry(
        val id: String,
        val name: String,
        val deviceType: String,
        val ip: String,
        val port: Int,
        val pin: String,
        val lastSeen: Long
    )

    private val selfId: String = UUID.randomUUID().toString().take(12)
    private val running = AtomicBoolean(false)
    private val peers = ConcurrentHashMap<String, PeerEntry>()
    private var listenSocket: DatagramSocket? = null
    private var multicastLock: WifiManager.MulticastLock? = null

    @Volatile
    private var selfName: String = initialName.trim().take(48).ifEmpty { "Android Device" }

    @Volatile
    private var selfDeviceType: String = initialDeviceType.trim().take(16).ifEmpty { "phone" }

    @Volatile
    private var selfPin: String = ""

    fun updateSelf(name: String, deviceType: String, pin: String) {
        val cleanName = name.trim().take(48)
        if (cleanName.isNotEmpty()) selfName = cleanName
        val cleanType = deviceType.trim().take(16)
        if (cleanType.isNotEmpty()) selfDeviceType = cleanType
        val cleanPin = pin.trim()
        if (cleanPin.isNotEmpty()) selfPin = cleanPin
    }

    fun start() {
        if (running.getAndSet(true)) return

        try {
            val wm = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
            val lock = wm?.createMulticastLock("AirCastDiscoveryLock")?.apply {
                setReferenceCounted(false)
                acquire()
            }
            multicastLock = lock
        } catch (_: Throwable) {
        }

        val listener = Thread({ listenLoop() }, "AirCast-Discovery-Listen").apply { isDaemon = true }
        val broadcaster = Thread({ broadcastLoop() }, "AirCast-Discovery-Broadcast").apply { isDaemon = true }
        listener.start()
        broadcaster.start()
    }

    fun stop() {
        if (!running.getAndSet(false)) return
        try {
            listenSocket?.close()
        } catch (_: Throwable) {
        }
        listenSocket = null
        try {
            multicastLock?.release()
        } catch (_: Throwable) {
        }
        multicastLock = null
        peers.clear()
    }

    fun getPeersJsonArray(): JSONArray {
        val now = System.currentTimeMillis()
        val array = JSONArray()
        val expired = ArrayList<String>()
        for ((id, peer) in peers) {
            if (now - peer.lastSeen > PEER_TTL_MS) {
                expired.add(id)
                continue
            }
            array.put(
                JSONObject()
                    .put("id", peer.id)
                    .put("name", peer.name)
                    .put("deviceType", peer.deviceType)
                    .put("ip", peer.ip)
                    .put("port", peer.port)
                    .put("pin", peer.pin)
                    .put("serverUrl", "http://\${peer.ip}:\${peer.port}")
                    .put("lastSeen", peer.lastSeen)
            )
        }
        for (id in expired) {
            peers.remove(id)
        }
        return array
    }

    private fun listenLoop() {
        try {
            val socket = DatagramSocket(null).apply {
                reuseAddress = true
                broadcast = true
                bind(InetSocketAddress("0.0.0.0", DISCOVERY_PORT))
            }
            listenSocket = socket
            val buf = ByteArray(2048)
            while (running.get()) {
                val packet = DatagramPacket(buf, buf.size)
                socket.receive(packet)
                val text = String(packet.data, packet.offset, packet.length, Charsets.UTF_8)
                try {
                    val json = JSONObject(text)
                    if (json.optString("app") != "aircast") continue
                    val id = json.optString("id", "").trim()
                    if (id.isEmpty() || id == selfId) continue
                    val senderIp = json.optString("ip", "").trim()
                        .ifEmpty { packet.address?.hostAddress.orEmpty() }
                    if (senderIp.isEmpty() || senderIp.startsWith("127.")) continue
                    val peerPort = json.optInt("port", 3000)
                    val peerName = json.optString("name", "Android Device").trim().take(48).ifEmpty { "Android Device" }
                    val peerType = json.optString("type", "tv").trim().take(16).ifEmpty { "tv" }
                    val peerPin = json.optString("pin", "").trim()
                    peers[id] = PeerEntry(
                        id = id,
                        name = peerName,
                        deviceType = peerType,
                        ip = senderIp,
                        port = if (peerPort in 1..65535) peerPort else 3000,
                        pin = peerPin,
                        lastSeen = System.currentTimeMillis()
                    )
                } catch (_: Throwable) {
                }
            }
        } catch (_: Throwable) {
        }
    }

    private fun broadcastLoop() {
        var sendSocket: DatagramSocket? = null
        try {
            sendSocket = DatagramSocket().apply { broadcast = true }
            while (running.get()) {
                val ip = LocalLanServer.getLocalLanIps(context).firstOrNull().orEmpty()
                val pin = selfPin
                if (ip.isNotEmpty() && pin.isNotEmpty()) {
                    val payload = JSONObject()
                        .put("app", "aircast")
                        .put("id", selfId)
                        .put("name", selfName)
                        .put("type", selfDeviceType)
                        .put("ip", ip)
                        .put("port", serverPort)
                        .put("pin", pin)
                        .toString()
                        .toByteArray(Charsets.UTF_8)

                    val targets = collectBroadcastAddresses()
                    for (target in targets) {
                        try {
                            val packet = DatagramPacket(payload, payload.size, target, DISCOVERY_PORT)
                            sendSocket.send(packet)
                        } catch (_: Throwable) {
                        }
                    }
                }
                try {
                    Thread.sleep(BEACON_INTERVAL_MS)
                } catch (_: InterruptedException) {
                    break
                }
            }
        } catch (_: Throwable) {
        } finally {
            try {
                sendSocket?.close()
            } catch (_: Throwable) {
            }
        }
    }

    private fun collectBroadcastAddresses(): Set<InetAddress> {
        val result = LinkedHashSet<InetAddress>()
        try {
            result.add(InetAddress.getByName("255.255.255.255"))
        } catch (_: Throwable) {
        }
        try {
            val interfaces = NetworkInterface.getNetworkInterfaces()
            if (interfaces != null) {
                while (interfaces.hasMoreElements()) {
                    val iface = interfaces.nextElement()
                    if (!iface.isUp || iface.isLoopback) continue
                    for (ifaceAddr in iface.interfaceAddresses) {
                        val addr = ifaceAddr.address
                        val bcast = ifaceAddr.broadcast
                        if (addr is Inet4Address && !addr.isLoopbackAddress && bcast != null) {
                            result.add(bcast)
                        }
                    }
                }
            }
        } catch (_: Throwable) {
        }
        return result
    }
}
`;
}

function generateBootReceiverKt(config: AndroidProjectConfig): string {
  return `package ${config.packageId}

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED ||
            intent.action == "android.intent.action.QUICKBOOT_POWERON"
        ) {
            val launchIntent = Intent(context, MainActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(launchIntent)
        }
    }
}
`;
}

function generateTvBannerXml(config: AndroidProjectConfig): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="320dp"
    android:height="180dp"
    android:viewportWidth="320"
    android:viewportHeight="180">
    <!-- Deep obsidian cinema background -->
    <path
        android:fillColor="#090C12"
        android:pathData="M0,0h320v180h-320z" />
    <!-- Subtle diagonal accent band -->
    <path
        android:fillColor="#111C2E"
        android:pathData="M180,0h140v180h-190z" />
    <!-- TV Screen frame -->
    <path
        android:pathData="M98,48h124c8,0 14,6 14,14v54c0,8 -6,14 -14,14h-124c-8,0 -14,-6 -14,-14v-54c0,-8 6,-14 14,-14z"
        android:strokeWidth="6"
        android:strokeColor="#F8FAFC" />
    <!-- Stand -->
    <path
        android:pathData="M128,144h64"
        android:strokeWidth="6"
        android:strokeColor="#22D3EE"
        android:strokeLineCap="round" />
    <!-- Cast signal arcs inside screen -->
    <path
        android:pathData="M106,108c10,0 18,8 18,18"
        android:strokeWidth="5"
        android:strokeColor="#22D3EE"
        android:strokeLineCap="round" />
    <path
        android:pathData="M106,92c19,0 34,15 34,34"
        android:strokeWidth="5"
        android:strokeColor="#06B6D4"
        android:strokeLineCap="round" />
    <!-- Center signal dot -->
    <path
        android:fillColor="#22D3EE"
        android:pathData="M182,82m-11,0a11,11 0 1,1 22,0a11,11 0 1,1 -22,0" />
    <!-- Accent bar top -->
    <path
        android:fillColor="#06B6D4"
        android:pathData="M0,0h320v4h-320z" />
</vector>
`;
}

function generateGithubWorkflow(): string {
  return `name: Build Android TV APK

on:
  push:
    branches: [ main, master ]
  workflow_dispatch:

jobs:
  build-apk:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up JDK 17
        uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: '17'

      - name: Setup Gradle 8.7
        uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: '8.7'

      - name: Configure Android SDK
        run: |
          SDK_DIR="\${ANDROID_SDK_ROOT:-\${ANDROID_HOME:-/usr/local/lib/android/sdk}}"
          echo "sdk.dir=\$SDK_DIR" > local.properties
          if [ -x "\$SDK_DIR/cmdline-tools/latest/bin/sdkmanager" ]; then
            yes | "\$SDK_DIR/cmdline-tools/latest/bin/sdkmanager" --licenses > /dev/null 2>&1 || true
            "\$SDK_DIR/cmdline-tools/latest/bin/sdkmanager" "platforms;android-34" "build-tools;34.0.0" > /dev/null
          fi

      - name: Build Debug APK
        run: gradle assembleDebug --no-daemon --stacktrace

      - name: Upload APK Artifact
        uses: actions/upload-artifact@v4
        with:
          name: AirCast-TV-Offline-APK
          path: app/build/outputs/apk/debug/app-debug.apk
`;
}

function generateReadmeKh(config: AndroidProjectConfig): string {
  return `# ${config.appName} — Android TV APK Project

គម្រោង Android TV (Kotlin + Leanback + WebView + Offline Assets) នេះត្រូវបានរៀបចំរួចរាល់សម្រាប់បង្កើតឯកសារ **.apk** និងដំឡើងនៅលើ **Android TV / Google TV / Android TV Box** ពិតប្រាកដ។

## ព័ត៌មានគម្រោង (Configuration)
- **App Name**: \`${config.appName}\`
- **Package ID**: \`${config.packageId}\`
- **Version**: \`${config.versionName}\` (code \`${config.versionCode}\`)
- **Launch Mode**: \`${config.launchMode === 'lan_server' ? `LAN Server (${config.serverUrl})` : 'Embedded Offline Receiver'}\`
- **Orientation**: \`${config.orientation}\`
- **Keep Screen On**: \`${config.keepScreenOn ? 'Yes' : 'No'}\`
- **Auto-Launch on TV Boot**: \`${config.autoStartOnBoot ? 'Yes' : 'No'}\`

## វិធីទី 1៖ បង្កើត APK ដោយស្វ័យប្រវត្តិលើ GitHub (ងាយស្រួលបំផុត - មិនបាច់ដំឡើង Android Studio)
1. បង្កើត Repository ថ្មីមួយនៅលើ [GitHub](https://github.com/new)។
2. Upload ឯកសារទាំងអស់ក្នុងថត ZIP នេះទៅកាន់ Repository នោះ (រួមទាំង \`.github/workflows/build-apk.yml\`)។
3. ចូលទៅផ្ទាំង **Actions** → ជ្រើសរើស **Build Android TV APK** → ចុច **Run workflow**។
4. រង់ចាំប្រហែល 2–3 នាទី រួចទាញយក **AirCast-TV-Offline-APK** (\`app-debug.apk\`)។

## វិធីទី 2៖ បង្កើត APK ដោយប្រើ Android Studio លើកុំព្យូទ័រ
1. បើក Android Studio → **Open** → ជ្រើសរើសថតគម្រោងនេះ។
2. រង់ចាំ Gradle Sync ចប់។
3. ចូលម៉ឺនុយ **Build → Build Bundle(s) / APK(s) → Build APK(s)**។
4. ឯកសារ APK នឹងនៅត្រង់៖ \`app/build/outputs/apk/debug/app-debug.apk\`

## វិធីដំឡើង APK នៅលើ Android TV ពិតប្រាកដ
### តាម USB Flash Drive
1. ចម្លង \`app-debug.apk\` ដាក់ចូល USB Drive។
2. ដោត USB ចូល Android TV → បើកកម្មវិធី File Manager (ដូចជា FX File Explorer ឬ X-plore)។
3. ចុចលើ \`app-debug.apk\` → អនុញ្ញាត **Install unknown apps** → ចុច **Install**។

### តាម ADB (Wi-Fi)
1. នៅលើ Android TV៖ **Settings → System → About** ចុចលើ **Build** 7 ដង → បើក **Developer Options → Wireless debugging / Network debugging**។
2. នៅលើកុំព្យូទ័រ៖
\`\`\`bash
adb connect <TV-IP-ADDRESS>:5555
adb install -r app/build/outputs/apk/debug/app-debug.apk
\`\`\`
`;
}

export async function buildAndroidProjectZip(
  rawConfig: Partial<AndroidProjectConfig>,
  rootDir: string
): Promise<{ buffer: Buffer; filename: string; config: AndroidProjectConfig }> {
  const config = sanitizeConfig(rawConfig);
  const zip = new JSZip();

  const pkgPath = config.packageId.replace(/\./g, '/');
  const escapedName = escapeXml(config.appName);

  // Root Gradle files
  zip.file(
    'settings.gradle.kts',
    `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "${escapeKotlinString(config.appName)}"
include(":app")
`
  );

  zip.file(
    'build.gradle.kts',
    `plugins {
    id("com.android.application") version "8.5.2" apply false
    id("org.jetbrains.kotlin.android") version "1.9.24" apply false
}
`
  );

  zip.file(
    'gradle.properties',
    `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
android.nonTransitiveRClass=true
`
  );

  // App module Gradle
  zip.file(
    'app/build.gradle.kts',
    `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "${config.packageId}"
    compileSdk = 34

    defaultConfig {
        applicationId = "${config.packageId}"
        minSdk = 21
        targetSdk = 34
        versionCode = ${config.versionCode}
        versionName = "${config.versionName}"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-ktx:1.9.1")
    implementation("androidx.webkit:webkit:1.11.0")
    implementation("androidx.leanback:leanback:1.0.0")
}
`
  );

  zip.file('app/proguard-rules.pro', `# Keep AndroidTVBridge JS interface\n-keepclassmembers class ${config.packageId}.MainActivity$AndroidTVBridge { public *; }\n`);

  // AndroidManifest & Kotlin sources
  zip.file('app/src/main/AndroidManifest.xml', generateAndroidManifest(config));
  zip.file(`app/src/main/java/${pkgPath}/MainActivity.kt`, generateMainActivityKt(config));
  zip.file(`app/src/main/java/${pkgPath}/LocalLanServer.kt`, generateLocalLanServerKt(config));
  zip.file(`app/src/main/java/${pkgPath}/LanDiscovery.kt`, generateLanDiscoveryKt(config));
  zip.file(`app/src/main/java/${pkgPath}/ScreenCaptureService.kt`, generateScreenCaptureServiceKt(config));
  if (config.autoStartOnBoot) {
    zip.file(`app/src/main/java/${pkgPath}/BootReceiver.kt`, generateBootReceiverKt(config));
  }

  // Android resources
  zip.file(
    'app/src/main/res/values/strings.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">${escapedName}</string>
</resources>
`
  );

  zip.file(
    'app/src/main/res/values/themes.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="Theme.AirCastTV" parent="@android:style/Theme.DeviceDefault.NoActionBar.Fullscreen">
        <item name="android:windowBackground">#090C12</item>
        <item name="android:colorPrimary">#06B6D4</item>
        <item name="android:colorPrimaryDark">#090C12</item>
        <item name="android:colorAccent">#22D3EE</item>
    </style>
</resources>
`
  );

  zip.file('app/src/main/res/drawable/tv_banner.xml', generateTvBannerXml(config));
  zip.file(
    'app/src/main/res/drawable/ic_launcher_background.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path android:fillColor="#090C12" android:pathData="M0,0h108v108h-108z" />
</vector>
`
  );
  zip.file(
    'app/src/main/res/drawable/ic_launcher_foreground.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:pathData="M28,36h52c4.4,0 8,3.6 8,8v24c0,4.4 -3.6,8 -8,8h-52c-4.4,0 -8,-3.6 -8,-8v-24c0,-4.4 3.6,-8 8,-8z"
        android:strokeWidth="5"
        android:strokeColor="#F8FAFC" />
    <path
        android:pathData="M40,82h28"
        android:strokeWidth="5"
        android:strokeColor="#22D3EE"
        android:strokeLineCap="round" />
    <path
        android:pathData="M28,60c6.6,0 12,5.4 12,12"
        android:strokeWidth="4.5"
        android:strokeColor="#22D3EE"
        android:strokeLineCap="round" />
    <path
        android:pathData="M28,48c13.2,0 24,10.8 24,24"
        android:strokeWidth="4.5"
        android:strokeColor="#06B6D4"
        android:strokeLineCap="round" />
</vector>
`
  );
  zip.file(
    'app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
`
  );

  // Also include generated PNG launcher icons for API 21-25 fallback
  const icon192Path = path.join(rootDir, 'public', 'pwa-192x192.png');
  const icon512Path = path.join(rootDir, 'public', 'pwa-512x512.png');
  if (fs.existsSync(icon192Path)) {
    const iconBuf = fs.readFileSync(icon192Path);
    zip.file('app/src/main/res/mipmap-xxxhdpi/ic_launcher.png', iconBuf);
    zip.file('app/src/main/res/mipmap-xhdpi/ic_launcher.png', iconBuf);
  }
  if (fs.existsSync(icon512Path)) {
    zip.file('play-store-icon-512.png', fs.readFileSync(icon512Path));
  }

  // Embed offline web assets into app/src/main/assets/www/
  const standalonePath = path.join(
    rootDir,
    'public',
    'assets',
    'aistudio',
    'AirCast_TV_Offline_________________________bbfcecd9.html'
  );
  const distIndexPath = path.join(rootDir, 'dist', 'index.html');

  if (fs.existsSync(distIndexPath)) {
    // Include built production React SPA files (with rewritten relative paths for WebViewAssetLoader)
    const distDir = path.join(rootDir, 'dist');
    const addDirRecursive = (srcDir: string, targetPrefix: string) => {
      for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
        if (entry.name === 'assets' && srcDir === distDir) {
          // Handle dist/assets carefully
        }
        const full = path.join(srcDir, entry.name);
        const rel = `${targetPrefix}/${entry.name}`;
        if (entry.isDirectory()) {
          // Skip duplicating huge nested original attachment if present
          if (rel.includes('assets/aistudio')) continue;
          addDirRecursive(full, rel);
        } else if (entry.isFile()) {
          if (entry.name === 'index.html' && srcDir === distDir) {
            const html = fs
              .readFileSync(full, 'utf8')
              .replace(/(src|href)="\/(assets\/|icon\.svg|pwa-|apple-touch-icon|manifest\.webmanifest)/g, '$1="./$2');
            zip.file(rel, html);
          } else {
            zip.file(rel, fs.readFileSync(full));
          }
        }
      }
    };
    addDirRecursive(distDir, 'app/src/main/assets/www');
  } else if (fs.existsSync(standalonePath)) {
    zip.file('app/src/main/assets/www/index.html', fs.readFileSync(standalonePath));
  }

  // Embed PC & USB Plug-and-Play Launcher ZIP directly in APK assets for 100% offline download on phone/tablet
  const { buffer: launcherZipBuffer } = await buildDesktopUsbLauncherZip(
    config.launchMode === 'lan_server' && config.serverUrl ? config.serverUrl : undefined,
    rootDir
  );
  zip.file('app/src/main/assets/www/AirCast-PC-USB-Launcher.zip', launcherZipBuffer);

  // GitHub Actions workflow + local build scripts + README
  zip.file('.github/workflows/build-apk.yml', generateGithubWorkflow());
  zip.file(
    'build-apk.sh',
    `#!/usr/bin/env bash
set -euo pipefail
echo "Building ${config.appName} Debug APK..."
gradle assembleDebug --no-daemon
echo "Done! APK path: app/build/outputs/apk/debug/app-debug.apk"
`
  );
  zip.file(
    'build-apk.bat',
    `@echo off
echo Building ${config.appName} Debug APK...
gradle assembleDebug --no-daemon
echo Done! APK path: app\\build\\outputs\\apk\\debug\\app-debug.apk
pause
`
  );
  zip.file('README-KH.md', generateReadmeKh(config));

  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  const slug = config.packageId.replace(/[^a-z0-9]/gi, '-');
  return { buffer, filename: `${slug}-android-tv-apk-project.zip`, config };
}
