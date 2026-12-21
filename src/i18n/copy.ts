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
    navReceiver: 'ទទួលការបញ្ចាំង',
    navSender: 'ផ្ញើចេញ',
    navInstall: 'ដំឡើង / APK',
    installApp: 'ដំឡើង App',
    receiverTitle: 'ឧបករណ៍នេះត្រៀមទទួលការបញ្ចាំង',
    receiverSubtitle:
      'បើកកម្មវិធីនេះលើទូរសព្ទ ថេប្លេត Android TV ឬកុំព្យូទ័រ — គ្រប់ឧបករណ៍ទាំងអស់អាចចាំទទួលការស៊ែរស្គ្រីនបានភ្លាមៗ។',
    waitingLabel: 'រួចរាល់ចាំទទួល',
    connectedLabel: 'កំពុងបញ្ចាំងផ្ទាល់',
    demoLabel: 'កំពុងបង្ហាញ Demo',
    demoBtn: 'សាកល្បង Demo',
    stopDemoBtn: 'បញ្ឈប់ Demo',
    manualSdpBtn: 'ភ្ជាប់ P2P ដោយដៃ',
    pinLabel: 'លេខកូដភ្ជាប់ (PIN)',
    refreshPin: 'ប្តូរលេខកូដ',
    lanUrlLabel: 'តំណភ្ជាប់ Wi-Fi ក្នុងផ្ទះ',
    copyUrl: 'ចម្លងតំណ',
    scanHint: 'ស្កេន QR ឬជ្រើសរើសឈ្មោះឧបករណ៍នេះពីផ្ទាំង "ផ្ញើចេញ" លើឧបករណ៍មួយទៀត',
    keepAwakeOn: 'អេក្រង់ភ្លឺរហូត',
    keepAwakeOff: 'បើកអេក្រង់រហូត',
    statsBtn: 'ស្ថិតិ',
    rotateBtn: 'បង្វិល',
    muteBtn: 'បិទសំឡេង',
    unmuteBtn: 'បើកសំឡេង',
    fullscreenBtn: 'ពេញអេក្រង់',
    disconnectBtn: 'ផ្តាច់',
    senderTitle: 'ផ្ញើអេក្រង់ទៅឧបករណ៍ផ្សេង',
    senderSubtitle: 'ជ្រើសរើសឧបករណ៍ចាំទទួលលើ Wi-Fi តែមួយ (ទូរសព្ទ, Tablet, TV ឬកុំព្យូទ័រ)',
    discoveredTvs: 'ឧបករណ៍ចាំទទួលដែលរកឃើញ',
    noDiscoveredTvs:
      'មិនទាន់រកឃើញឧបករណ៍ចាំទទួលទេ។ សូមបើកកម្មវិធីនេះលើទូរសព្ទ, Tablet, Android TV ឬកុំព្យូទ័រផ្សេងទៀត។',
    enterPinLabel: 'លេខកូដ PIN របស់ឧបករណ៍ទទួល',
    deviceTypeLabel: 'ប្រភេទឧបករណ៍ផ្ញើ',
    qualityLabel: 'កម្រិតគុណភាពវីដេអូ',
    startShareBtn: 'ចាប់ផ្តើមចាប់អេក្រង់',
    castNowBtn: 'ភ្ជាប់ & បញ្ចាំងភ្លាម',
    stopShareBtn: 'បញ្ឈប់',
    localPreviewTitle: 'ទិដ្ឋភាពអេក្រង់កំពុងផ្ញើ',
    localPreviewHint: 'ចុច "ចាប់ផ្តើមចាប់អេក្រង់" ដើម្បីជ្រើសរើសអេក្រង់ ឬផ្ទាំងកម្មវិធី',
    mobileUnsupported:
      'Browser លើទូរសព្ទខ្លះមិនគាំទ្រការចាប់អេក្រង់ផ្ទាល់ (getDisplayMedia) ទេ។ សូមប្រើទូរសព្ទជាឧបករណ៍ទទួល ឬប្រើមុខងារ Cast/Smart View របស់ទូរសព្ទដើម្បីផ្ញើចេញ។',
    installTitle: 'ដំឡើងលើគ្រប់ឧបករណ៍ (TV · Phone · Tablet · PC)',
    installSubtitle:
      'ទាញយកគម្រោង Android APK សម្រាប់ដំឡើងលើ Android TV, ទូរសព្ទ និង Tablet ឬដំឡើងជា PWA លើកុំព្យូទ័រភ្លាមៗ។',
    honestNoteTitle: 'ចំណាំអំពីឯកសារ .APK',
    honestNoteBody:
      'បរិស្ថាននេះបង្កើតគម្រោង Android Kotlin/Leanback ពេញលេញ (រួមទាំង GitHub Actions) ដើម្បីចងក្រងជា app-debug.apk ដោយស្វ័យប្រវត្តិ និងដំឡើងបានលើ Android TV, ទូរសព្ទ និង Tablet។',
    downloadZipBtn: 'ទាញយកគម្រោង APK (.ZIP)',
    downloadHtmlBtn: 'ទាញយក HTML Offline',
    downloadingZip: 'កំពុងបង្កើត .ZIP...',
    customizerTitle: 'កំណត់រចនាសម្ព័ន្ធ Android App',
    previewManifest: 'AndroidManifest.xml',
    previewBanner: 'TV Home Banner',
    githubMethodTitle: 'វិធីទី 1៖ បង្កើត APK ដោយស្វ័យប្រវត្តិលើ GitHub',
    studioMethodTitle: 'វិធីទី 2៖ បង្កើត APK ក្នុង Android Studio',
    sideloadMethodTitle: 'វិធីទី 3៖ ដំឡើង APK តាម USB ឬ ADB',
  },
  en: {
    navReceiver: 'Receive',
    navSender: 'Cast',
    navInstall: 'Install / APK',
    installApp: 'Install App',
    receiverTitle: 'Ready to Receive Cast',
    receiverSubtitle:
      'Open this app on a phone, tablet, Android TV, or computer — every device works as an instant screen receiver.',
    waitingLabel: 'Ready to receive',
    connectedLabel: 'Mirroring live',
    demoLabel: 'Demo Preview',
    demoBtn: 'Demo Preview',
    stopDemoBtn: 'Stop Demo',
    manualSdpBtn: 'Manual P2P Pair',
    pinLabel: 'Pairing PIN',
    refreshPin: 'New PIN',
    lanUrlLabel: 'Local Wi-Fi Link',
    copyUrl: 'Copy Link',
    scanHint: 'Scan the QR code or select this device from the Cast tab on another device',
    keepAwakeOn: 'Screen Awake ON',
    keepAwakeOff: 'Keep Screen Awake',
    statsBtn: 'Stats',
    rotateBtn: 'Rotate',
    muteBtn: 'Mute',
    unmuteBtn: 'Unmute',
    fullscreenBtn: 'Fullscreen',
    disconnectBtn: 'Disconnect',
    senderTitle: 'Cast to Another Device',
    senderSubtitle: 'Choose any active receiver on the same Wi-Fi (Phone, Tablet, TV, or Computer)',
    discoveredTvs: 'Active Receivers on Wi-Fi',
    noDiscoveredTvs:
      'No active receivers found yet. Open this app on another phone, tablet, Android TV, or computer.',
    enterPinLabel: 'Receiver Pairing PIN',
    deviceTypeLabel: 'Sender Device Type',
    qualityLabel: 'Video Quality Preset',
    startShareBtn: 'Start Screen Capture',
    castNowBtn: 'Connect & Cast',
    stopShareBtn: 'Stop',
    localPreviewTitle: 'Local Sender Preview',
    localPreviewHint: 'Click "Start Screen Capture" to pick a screen, window, or browser tab',
    mobileUnsupported:
      'Some mobile browsers do not support getDisplayMedia screen capture. Your phone works great as a receiver, or use native Cast / Smart View to cast out.',
    installTitle: 'Install on Every Device (TV · Phone · Tablet · PC)',
    installSubtitle:
      'Download the ready-to-build Android APK project for Android TV, phones, and tablets, or install as a PWA on computers.',
    honestNoteTitle: 'About Binary .APK Builds',
    honestNoteBody:
      'This workspace packages a complete Kotlin/Leanback Android project with GitHub Actions so you can automatically build app-debug.apk for Android TV, phones, and tablets.',
    downloadZipBtn: 'Download APK Project (.ZIP)',
    downloadHtmlBtn: 'Download Offline HTML',
    downloadingZip: 'Packaging .ZIP...',
    customizerTitle: 'Android App Configuration',
    previewManifest: 'AndroidManifest.xml',
    previewBanner: 'TV Home Banner',
    githubMethodTitle: 'Option 1: Cloud APK Build via GitHub Actions',
    studioMethodTitle: 'Option 2: Build in Android Studio',
    sideloadMethodTitle: 'Option 3: Sideload APK (USB / ADB)',
  },
};
