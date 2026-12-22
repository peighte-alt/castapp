import JSZip from 'jszip';

function sanitizeOrigin(rawOrigin?: string): string {
  const fallback = 'https://ais-pre-bmrq6g2kitkzlpstqsxoyr-196375062780.asia-southeast1.run.app';
  if (!rawOrigin || typeof rawOrigin !== 'string') return fallback;
  const trimmed = rawOrigin.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return fallback;
    // Strip path/query/hash and block characters unsafe for shell/batch scripts
    const clean = parsed.origin;
    if (/[^a-zA-Z0-9.:\/\-]/.test(clean)) return fallback;
    return clean;
  } catch {
    return fallback;
  }
}

export async function buildDesktopUsbLauncherZip(rawOrigin?: string): Promise<{
  buffer: Buffer;
  filename: string;
}> {
  const appOrigin = sanitizeOrigin(rawOrigin);
  const zip = new JSZip();

  const windowsBat = `@echo off
chcp 65001 >nul
title AirCast TV Offline - PC ^& USB Plug-and-Play
set "APP_URL=${appOrigin}"
set "USB_PORT=3001"
set "DEVICE_PORT=3000"

echo.
echo ================================================================
echo   AirCast TV Offline - Computer ^& USB Plug-and-Play Launcher
echo ================================================================
echo.

:: Locate Edge or Chrome for standalone app window mode
set "BROWSER="
if exist "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" set "BROWSER=%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe"
if not defined BROWSER if exist "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" set "BROWSER=%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe"
if not defined BROWSER if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" set "BROWSER=%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe"
if not defined BROWSER if exist "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" set "BROWSER=%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe"

:: Check for ADB (bundled in same folder or on PATH)
set "ADB_BIN="
if exist "%~dp0adb.exe" set "ADB_BIN=%~dp0adb.exe"
if not defined ADB_BIN if exist "%~dp0platform-tools\\adb.exe" set "ADB_BIN=%~dp0platform-tools\\adb.exe"
if not defined ADB_BIN (
  where adb >nul 2>nul
  if not errorlevel 1 set "ADB_BIN=adb"
)

if defined ADB_BIN (
  echo [OK] ADB found - starting automatic USB Plug-and-Play watcher...
  echo      Plug in your Android phone or tablet via USB cable anytime.
  echo.
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0AirCast-USB-AutoWatch.ps1" -AdbPath "%ADB_BIN%" -AppUrl "%APP_URL%" -BrowserPath "%BROWSER%"
  goto :eof
)

echo [INFO] Opening AirCast as a standalone desktop app window...
echo        Tip: For USB with NO extra tools, plug in USB and turn ON
echo        "USB Tethering" on your phone/tablet Settings.
echo.
if defined BROWSER (
  start "" "%BROWSER%" --app="%APP_URL%" --window-size=1280,760
) else (
  start "" "%APP_URL%"
)
echo [INFO] To enable automatic zero-tap USB detection (ADB):
echo        Download Android Platform Tools and place adb.exe next to this file,
echo        then double-click AirCast-USB-Windows.bat again.
echo.
pause
`;

  const windowsPs1 = `param(
  [string]$AdbPath = "adb",
  [string]$AppUrl = "${appOrigin}",
  [string]$BrowserPath = ""
)

$ErrorActionPreference = "SilentlyContinue"
$connectedSerials = @{}
$usbPort = 3001
$devicePort = 3000

function Open-AirCastWindow([string]$url) {
  if ($BrowserPath -and (Test-Path $BrowserPath)) {
    Start-Process -FilePath $BrowserPath -ArgumentList @("--app=$url", "--window-size=1280,760")
  } else {
    Start-Process $url
  }
}

Write-Host "Watching USB ports for Android phone / tablet..." -ForegroundColor Cyan
Write-Host "Press Ctrl+C to stop." -ForegroundColor DarkGray
Write-Host ""

# Open main desktop app window if no USB device is already connected
$initialLines = & $AdbPath devices | Select-Object -Skip 1 | Where-Object { $_ -match "\\tdevice$" }
if (-not $initialLines) {
  Open-AirCastWindow $AppUrl
}

while ($true) {
  $lines = & $AdbPath devices | Select-Object -Skip 1 | Where-Object { $_ -match "\\tdevice$" }
  $current = @{}

  foreach ($line in $lines) {
    $serial = ($line -split "\\s+")[0].Trim()
    if (-not $serial) { continue }
    $current[$serial] = $true

    if (-not $connectedSerials.ContainsKey($serial)) {
      Write-Host "[USB CONNECTED] $serial - linking direct USB bridge..." -ForegroundColor Green
      & $AdbPath -s $serial forward "tcp:$usbPort" "tcp:$devicePort" | Out-Null
      & $AdbPath -s $serial shell am start -n "com.aircast.tv.offline/.MainActivity" | Out-Null
      Start-Sleep -Milliseconds 900
      $directUrl = "http://127.0.0.1:$usbPort/?usb=1"
      Write-Host "[READY] Opening $directUrl" -ForegroundColor Cyan
      Open-AirCastWindow $directUrl
    }
  }

  $connectedSerials = $current
  Start-Sleep -Seconds 2
}
`;

  const shortcutBat = `@echo off
chcp 65001 >nul
set "APP_URL=${appOrigin}"
set "SHORTCUT=%USERPROFILE%\\Desktop\\AirCast TV Offline.lnk"
set "TARGET="
if exist "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" set "TARGET=%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe"
if not defined TARGET if exist "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" set "TARGET=%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe"
if not defined TARGET if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" set "TARGET=%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe"
if not defined TARGET if exist "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" set "TARGET=%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe"

if not defined TARGET (
  echo Chrome or Edge not found. Opening in default browser...
  start "" "%APP_URL%"
  pause
  exit /b
)

powershell -NoProfile -Command "$s=(New-Object -COM WScript.Shell).CreateShortcut('%SHORTCUT%'); $s.TargetPath='%TARGET%'; $s.Arguments='--app=%APP_URL% --window-size=1280,760'; $s.Description='AirCast TV Offline'; $s.Save()"
echo [OK] Created Desktop shortcut: AirCast TV Offline
pause
`;

  const unixSh = `#!/usr/bin/env bash
set -e

APP_URL="${appOrigin}"
USB_PORT="3001"
DEVICE_PORT="3000"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

open_app_window() {
  local url="$1"
  if [[ "$OSTYPE" == "darwin"* ]]; then
    if [ -d "/Applications/Google Chrome.app" ]; then
      open -na "Google Chrome" --args --app="$url" --window-size=1280,760
      return
    fi
    if [ -d "/Applications/Microsoft Edge.app" ]; then
      open -na "Microsoft Edge" --args --app="$url" --window-size=1280,760
      return
    fi
    open "$url"
  else
    for bin in google-chrome chromium chromium-browser microsoft-edge; do
      if command -v "$bin" >/dev/null 2>&1; then
        nohup "$bin" --app="$url" --window-size=1280,760 >/dev/null 2>&1 &
        return
      fi
    done
    if command -v xdg-open >/dev/null 2>&1; then
      xdg-open "$url" >/dev/null 2>&1 &
    else
      echo "Open this URL in your browser: $url"
    fi
  fi
}

ADB_BIN=""
if [ -x "$SCRIPT_DIR/adb" ]; then
  ADB_BIN="$SCRIPT_DIR/adb"
elif [ -x "$SCRIPT_DIR/platform-tools/adb" ]; then
  ADB_BIN="$SCRIPT_DIR/platform-tools/adb"
elif command -v adb >/dev/null 2>&1; then
  ADB_BIN="$(command -v adb)"
fi

echo "================================================================"
echo "  AirCast TV Offline - Computer & USB Plug-and-Play Launcher"
echo "================================================================"
echo ""

if [ -z "$ADB_BIN" ]; then
  echo "[INFO] Opening AirCast desktop app window..."
  echo "       USB without ADB: plug in USB cable and turn ON USB Tethering."
  open_app_window "$APP_URL"
  exit 0
fi

echo "[OK] ADB found - watching USB ports for Android phone / tablet..."
echo "     Press Ctrl+C to stop."
SEEN=""

if ! "$ADB_BIN" devices | tail -n +2 | grep -q $'\\tdevice$'; then
  open_app_window "$APP_URL"
fi

while true; do
  CURRENT="$("$ADB_BIN" devices | tail -n +2 | awk '$2=="device"{print $1}')"
  for serial in $CURRENT; do
    if ! echo " $SEEN " | grep -q " $serial "; then
      echo "[USB CONNECTED] $serial -> forwarding port $USB_PORT to $DEVICE_PORT"
      "$ADB_BIN" -s "$serial" forward "tcp:$USB_PORT" "tcp:$DEVICE_PORT" >/dev/null 2>&1 || true
      "$ADB_BIN" -s "$serial" shell am start -n "com.aircast.tv.offline/.MainActivity" >/dev/null 2>&1 || true
      sleep 1
      open_app_window "http://127.0.0.1:$USB_PORT/?usb=1"
    fi
  done
  SEEN="$CURRENT"
  sleep 2
done
`;

  const readme = `AirCast TV Offline — កម្មវិធីកុំព្យូទ័រ និង USB ដោតដំណើរការភ្លាម (Plug & Play)
================================================================================

1) ដំឡើងជាកម្មវិធីលើកុំព្យូទ័រ / Browser (Windows, macOS, Linux)
----------------------------------------------------------------
- វិធីងាយបំផុត (Browser / PWA):
  បើកតំណ ${appOrigin} ក្នុង Chrome ឬ Edge -> ចុចប៊ូតុង "ដំឡើងលើកុំព្យូទ័រ / Browser"
  (ឬរូប Install នៅចុងរបា URL)។
- វិធីបង្កើត Shortcut លើ Desktop (Windows):
  ចុច 2 ដងលើ "Install-Desktop-Shortcut-Windows.bat"។

2) វិធីប្រើ USB ដោតដំណើរការភ្លាម — មិនចាំបាច់ Wi-Fi ឬ ADB (ងាយបំផុត!)
---------------------------------------------------------------------
- ដោតខ្សែ USB ពីទូរសព្ទ ឬ Tablet ទៅកុំព្យូទ័រ (ឬ Android TV/Box)។
- លើទូរសព្ទ/Tablet៖ បើក Settings -> Hotspot & Tethering -> បើក "USB Tethering"។
- បើកកម្មវិធី AirCast ទាំងពីរឧបករណ៍ — ភ្ជាប់គ្នាផ្ទាល់តាមខ្សែ USB លឿនបំផុត (1–3ms)។

3) វិធី USB Plug-and-Play ស្វ័យប្រវត្តិ (គ្រាន់តែដោត -> បើកភ្លាម)
------------------------------------------------------------------
- លើទូរសព្ទ/Tablet (ធ្វើតែម្តង)៖
  1. ដំឡើង AirCast TV Offline APK
  2. បើក Developer Options -> USB Debugging
- លើកុំព្យូទ័រ៖
  1. ដាក់ adb.exe (ពី Android SDK Platform-Tools) នៅក្នុងថតដូចគ្នានឹងឯកសារនេះ (ឬដំឡើងលើ PATH)
  2. Windows: ចុច 2 ដងលើ "AirCast-USB-Windows.bat"
     macOS / Linux: រត់ "chmod +x AirCast-USB-Mac-Linux.sh && ./AirCast-USB-Mac-Linux.sh"
  3. ពេលដោតខ្សែ USB ភ្លាម កម្មវិធីនឹងភ្ជាប់ http://127.0.0.1:3001 ដោយស្វ័យប្រវត្តិ!

ENGLISH SUMMARY
---------------
1. Browser/Desktop App: Open ${appOrigin} in Chrome/Edge and click Install App,
   or run Install-Desktop-Shortcut-Windows.bat on Windows.
2. USB Zero-Setup (no Wi-Fi, no ADB): Plug USB cable phone/tablet <-> PC and enable
   "USB Tethering" in phone/tablet settings. Open AirCast on both devices.
3. Auto Plug-and-Play USB (ADB): Enable USB Debugging once, install AirCast APK,
   put adb in this folder (or PATH), and run AirCast-USB-Windows.bat or
   AirCast-USB-Mac-Linux.sh. Plugging in USB auto-forwards port 3001 -> 3000 and
   opens the direct USB session automatically.
`;

  zip.file('AirCast-USB-Windows.bat', windowsBat.replace(/\n/g, '\r\n'));
  zip.file('AirCast-USB-AutoWatch.ps1', windowsPs1.replace(/\n/g, '\r\n'));
  zip.file('Install-Desktop-Shortcut-Windows.bat', shortcutBat.replace(/\n/g, '\r\n'));
  zip.file('AirCast-USB-Mac-Linux.sh', unixSh, { unixPermissions: '755' });
  zip.file('README-USB-KH-EN.txt', readme);

  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return {
    buffer,
    filename: 'AirCast-PC-USB-Launcher.zip',
  };
}
