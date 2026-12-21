# AirCast TV Offline

Offline local Wi-Fi screen mirroring receiver and sender for **Android TV / Google TV / Android TV Box** with D-pad remote navigation, WebRTC P2P pairing (PIN + QR code), PWA installation, and automated Android TV `.apk` builds via GitHub Actions.

## Download APK
Once GitHub Actions completes, download **`AirCast-TV-Offline.apk`** directly from the **Releases** section (`latest`) on this repository, or from **Actions → Build & Release Android TV APK → Artifacts**.

## Install on Android TV
1. **USB Drive**: Copy `AirCast-TV-Offline.apk` to a USB drive, plug it into your Android TV, open a file manager, allow **Install unknown apps**, and install.
2. **ADB over Wi-Fi**:
   ```bash
   adb connect <TV-IP-ADDRESS>:5555
   adb install -r AirCast-TV-Offline.apk
   ```

## Local Development
```bash
npm install --legacy-peer-deps
npm run dev
```
