import type { Lang } from '../types/aircast';

export const copy: Record<
  Lang,
  {
    navReceiver: string;
    navSender: string;
    navInstall: string;
    installApp: string;
    receiverTitle: string;
    receiverSubtitle: string;
    waitingLabel: string;
    connectedLabel: string;
    demoLabel: string;
    demoBtn: string;
    stopDemoBtn: string;
    manualSdpBtn: string;
    pinLabel: string;
    refreshPin: string;
    lanUrlLabel: string;
    copyUrl: string;
    scanHint: string;
    keepAwakeOn: string;
    keepAwakeOff: string;
    statsBtn: string;
    rotateBtn: string;
    muteBtn: string;
    unmuteBtn: string;
    fullscreenBtn: string;
    disconnectBtn: string;
    senderTitle: string;
    senderSubtitle: string;
    discoveredTvs: string;
    noDiscoveredTvs: string;
    enterPinLabel: string;
    deviceTypeLabel: string;
    qualityLabel: string;
    startShareBtn: string;
    castNowBtn: string;
    stopShareBtn: string;
    localPreviewTitle: string;
    localPreviewHint: string;
    mobileUnsupported: string;
    installTitle: string;
    installSubtitle: string;
    honestNoteTitle: string;
    honestNoteBody: string;
    downloadZipBtn: string;
    downloadHtmlBtn: string;
    downloadingZip: string;
    customizerTitle: string;
    previewManifest: string;
    previewBanner: string;
    githubMethodTitle: string;
    studioMethodTitle: string;
    sideloadMethodTitle: string;
  }
> = {
  km: {
    navReceiver: 'ទទួល TV',
    navSender: 'ផ្ញើចេញ',
    navInstall: 'ដំឡើង APK',
    installApp: 'ដំឡើង App',
    receiverTitle: 'ត្រៀមទទួលការស៊ែរស្គ្រីន',
    receiverSubtitle:
      'ភ្ជាប់ទូរសព្ទ ថេប្លេត ឬកុំព្យូទ័រ ទៅ Wi-Fi ឬ TV Hotspot តែមួយ រួចស្កេន QR ឬបញ្ចូល PIN។',
    waitingLabel: 'កំពុងរង់ចាំការតភ្ជាប់',
    connectedLabel: 'បានតភ្ជាប់ផ្ទាល់ P2P',
    demoLabel: 'កំពុងបង្ហាញ Demo',
    demoBtn: 'សាកល្បង Demo',
    stopDemoBtn: 'បញ្ឈប់ Demo',
    manualSdpBtn: 'WebRTC SDP ដោយដៃ',
    pinLabel: 'លេខកូដភ្ជាប់ (PIN)',
    refreshPin: 'ប្តូរលេខកូដ',
    lanUrlLabel: 'អាសយដ្ឋាន LAN',
    copyUrl: 'ចម្លងតំណ',
    scanHint: 'ស្កេន QR លើទូរសព្ទ ឬបើកតំណ LAN ខាងលើដើម្បីភ្ជាប់ស្វ័យប្រវត្តិ',
    keepAwakeOn: 'បើកអេក្រង់រហូត',
    keepAwakeOff: 'បិទ Keep Awake',
    statsBtn: 'ស្ថិតិ',
    rotateBtn: 'បង្វិល',
    muteBtn: 'បិទសំឡេង',
    unmuteBtn: 'បើកសំឡេង',
    fullscreenBtn: 'ពេញអេក្រង់',
    disconnectBtn: 'ផ្តាច់',
    senderTitle: 'ផ្ញើអេក្រង់ទៅ Android TV',
    senderSubtitle: 'ជ្រើសរើស TV លើ Wi-Fi តែមួយ ឬបញ្ចូលលេខកូដ PIN 6 ខ្ទង់',
    discoveredTvs: 'Android TV ដែលរកឃើញលើ Wi-Fi',
    noDiscoveredTvs: 'មិនទាន់រកឃើញ TV សកម្មទេ។ សូមបើកផ្ទាំង "ទទួល TV" លើ Android TV ជាមុនសិន។',
    enterPinLabel: 'លេខកូដ PIN របស់ TV',
    deviceTypeLabel: 'ប្រភេទឧបករណ៍',
    qualityLabel: 'កម្រិតគុណភាពវីដេអូ',
    startShareBtn: 'ចាប់ផ្តើមចាប់អេក្រង់',
    castNowBtn: 'ភ្ជាប់ & ផ្ញើទៅ TV',
    stopShareBtn: 'បញ្ឈប់',
    localPreviewTitle: 'ទិដ្ឋភាពអេក្រង់កំពុងផ្ញើ',
    localPreviewHint: 'ចុច "ចាប់ផ្តើមចាប់អេក្រង់" ដើម្បីជ្រើសរើសអេក្រង់ ឬផ្ទាំងកម្មវិធី',
    mobileUnsupported:
      'Browser លើទូរសព្ទខ្លះមិនគាំទ្រការចាប់អេក្រង់ផ្ទាល់ (getDisplayMedia) ទេ។ សូមប្រើកុំព្យូទ័រ ឬមុខងារ Cast/Smart View របស់ទូរសព្ទជំនួស។',
    installTitle: 'ដំឡើង AirCast TV លើ Android TV ពិតប្រាកដ',
    installSubtitle:
      'កែតម្រូវឈ្មោះ Package ID និងទាញយកគម្រោង Kotlin Leanback APK ដែលរួចរាល់សម្រាប់បង្កើត .apk និងដំឡើងលើ TV។',
    honestNoteTitle: 'ចំណាំសំខាន់អំពីការបង្កើតឯកសារ .APK',
    honestNoteBody:
      'បរិស្ថាននេះមិនមាន Android SDK / Gradle សម្រាប់ចងក្រង .apk ដោយផ្ទាល់ទេ។ ដូច្នេះកម្មវិធីបង្កើតកញ្ចប់គម្រោង Android TV (Kotlin + Leanback + Offline Assets + GitHub Actions Workflow) ដែលរួចរាល់ 100% ដើម្បីចងក្រងជា app-debug.apk ដោយឥតគិតថ្លៃ។',
    downloadZipBtn: 'ទាញយកគម្រោង APK (.ZIP)',
    downloadHtmlBtn: 'ទាញយក HTML Offline',
    downloadingZip: 'កំពុងបង្កើត .ZIP...',
    customizerTitle: 'កំណត់រចនាសម្ព័ន្ធ Android TV App',
    previewManifest: 'AndroidManifest.xml',
    previewBanner: 'TV Home Banner',
    githubMethodTitle: 'វិធីទី 1៖ បង្កើត APK ដោយស្វ័យប្រវត្តិលើ GitHub (មិនបាច់ដំឡើង Android Studio)',
    studioMethodTitle: 'វិធីទី 2៖ បង្កើត APK ក្នុង Android Studio',
    sideloadMethodTitle: 'វិធីទី 3៖ ដំឡើង APK លើ Android TV តាម USB ឬ ADB',
  },
  en: {
    navReceiver: 'TV Receiver',
    navSender: 'Cast Sender',
    navInstall: 'Install APK',
    installApp: 'Install App',
    receiverTitle: 'Ready to Receive Screen Cast',
    receiverSubtitle:
      'Connect your phone, tablet, or computer to the same Wi-Fi or TV Hotspot, then scan the QR code or enter the PIN.',
    waitingLabel: 'Waiting for connection',
    connectedLabel: 'Connected via P2P',
    demoLabel: 'Demo Preview active',
    demoBtn: 'Demo Preview',
    stopDemoBtn: 'Stop Demo',
    manualSdpBtn: 'Manual WebRTC SDP',
    pinLabel: 'Pairing PIN',
    refreshPin: 'New PIN',
    lanUrlLabel: 'Local LAN URL',
    copyUrl: 'Copy URL',
    scanHint: 'Scan the QR code on your phone or open the LAN URL above to pair automatically',
    keepAwakeOn: 'Screen Awake ON',
    keepAwakeOff: 'Keep Screen Awake',
    statsBtn: 'Stats',
    rotateBtn: 'Rotate',
    muteBtn: 'Mute',
    unmuteBtn: 'Unmute',
    fullscreenBtn: 'Fullscreen',
    disconnectBtn: 'Disconnect',
    senderTitle: 'Cast Screen to Android TV',
    senderSubtitle: 'Pick a TV receiver on the same Wi-Fi or enter its 6-digit PIN code',
    discoveredTvs: 'Active Android TV Receivers on LAN',
    noDiscoveredTvs: 'No active TV receivers found yet. Open the TV Receiver tab on your Android TV first.',
    enterPinLabel: 'TV Pairing PIN',
    deviceTypeLabel: 'Device Type',
    qualityLabel: 'Video Quality Preset',
    startShareBtn: 'Start Screen Capture',
    castNowBtn: 'Connect & Cast to TV',
    stopShareBtn: 'Stop',
    localPreviewTitle: 'Local Sender Preview',
    localPreviewHint: 'Click "Start Screen Capture" to pick a screen, window, or browser tab',
    mobileUnsupported:
      'Some mobile browsers do not support getDisplayMedia screen capture directly. Use a desktop browser or native Cast / Smart View instead.',
    installTitle: 'Install AirCast TV on a Real Android TV',
    installSubtitle:
      'Customize your app name, package ID, and startup mode, then download a ready-to-build Kotlin Leanback Android TV APK project.',
    honestNoteTitle: 'About Binary .APK Compilation',
    honestNoteBody:
      'This web workspace does not include the Android SDK or Gradle to compile a binary .apk directly. Instead, it packages a complete, compile-ready Android TV Kotlin project (with Leanback banner, offline assets, and a GitHub Actions workflow) so you can build app-debug.apk for free in one click.',
    downloadZipBtn: 'Download APK Project (.ZIP)',
    downloadHtmlBtn: 'Download Offline HTML',
    downloadingZip: 'Packaging .ZIP...',
    customizerTitle: 'Android TV App Configuration',
    previewManifest: 'AndroidManifest.xml',
    previewBanner: 'TV Home Banner',
    githubMethodTitle: 'Option 1: One-Click Cloud APK Build via GitHub Actions',
    studioMethodTitle: 'Option 2: Build in Android Studio',
    sideloadMethodTitle: 'Option 3: Sideload APK onto Android TV (USB / ADB)',
  },
};
