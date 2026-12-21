import JSZip from 'jszip';
import fs from 'fs';
import path from 'path';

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
    <uses-permission android:name="android.permission.WAKE_LOCK" />
    <uses-permission android:name="android.permission.RECORD_AUDIO" />
    <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />${bootPermission}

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
        </activity>${bootReceiver}

    </application>
</manifest>
`;
}

function generateMainActivityKt(config: AndroidProjectConfig): string {
  const pkg = config.packageId;
  const startUrl =
    config.launchMode === 'lan_server' && config.serverUrl
      ? escapeKotlinString(config.serverUrl)
      : `https://appassets.androidplatform.net/assets/www/index.html${config.defaultReceiverMode ? '?mode=receiver&tv=1' : ''}`;

  const keepAwakeFlag = config.keepScreenOn
    ? '        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)\n'
    : '';

  return `package ${pkg}

import android.annotation.SuppressLint
import android.app.UiModeManager
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.net.wifi.WifiManager
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.text.format.Formatter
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
import androidx.activity.ComponentActivity
import androidx.webkit.WebViewAssetLoader
import java.net.Inet4Address
import java.net.NetworkInterface

class MainActivity : ComponentActivity() {

    private var webView: WebView? = null
    private val assetHost = "appassets.androidplatform.net"
    private val embeddedFallbackUrl = "https://appassets.androidplatform.net/assets/www/index.html"
    private val primaryStartUrl = "${startUrl}"

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
${keepAwakeFlag}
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
                    userAgentString = userAgentString + " AirCastTVApp/1.0"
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
        if (hasFocus) {
            window.decorView.post { hideSystemBars() }
        }
    }

    private fun hideSystemBars() {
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

    override fun onDestroy() {
        webView?.destroy()
        webView = null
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
            try {
                val interfaces = NetworkInterface.getNetworkInterfaces()
                var fallbackIp = ""
                while (interfaces.hasMoreElements()) {
                    val iface = interfaces.nextElement()
                    if (!iface.isUp || iface.isLoopback) continue
                    val addrs = iface.inetAddresses
                    while (addrs.hasMoreElements()) {
                        val addr = addrs.nextElement()
                        if (!addr.isLoopbackAddress && addr is Inet4Address) {
                            val ip = addr.hostAddress ?: continue
                            if (ip.startsWith("192.168.") || ip.startsWith("10.")) {
                                return ip
                            }
                            if (fallbackIp.isEmpty() && !ip.startsWith("169.254.")) {
                                fallbackIp = ip
                            }
                        }
                    }
                }
                if (fallbackIp.isNotEmpty()) return fallbackIp
            } catch (_: Exception) {
            }
            return try {
                @Suppress("DEPRECATION")
                val wm = activity.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
                @Suppress("DEPRECATION")
                Formatter.formatIpAddress(wm.connectionInfo.ipAddress)
            } catch (_: Exception) {
                ""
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
