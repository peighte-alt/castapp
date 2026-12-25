import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bluetooth,
  Cast,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Laptop,
  Loader2,
  Maximize,
  Minimize,
  MonitorDown,
  MousePointer2,
  Power,
  Radio,
  Scaling,
  Smartphone,
  Tablet,
  Tv,
  Usb,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useSignalingSocket, type SignalMessage } from './hooks/useSignalingSocket';
import { usePWAInstall } from './hooks/usePWAInstall';
import {
  detectDeviceKind,
  getDeviceKindLabel,
  loadSavedReceiverName,
  saveReceiverName,
} from './utils/device';
import { generatePin } from './utils/clipboard';
import type { DiscoveredPeer, Lang, NetworkInfo, ToastMessage } from './types/aircast';

const RTC_CONFIG: RTCConfiguration = { iceServers: [] };

const COPY = {
  km: {
    title: 'បញ្ចាំងអេក្រង់ឥតខ្សែ',
    searching: 'កំពុងស្វែងរកឧបករណ៍...',
    foundMany: (n: number) => `រកឃើញ ${n} ឧបករណ៍ — ចុចដើម្បីបញ្ចាំង`,
    connecting: (name: string) => `កំពុងភ្ជាប់ទៅ ${name}...`,
    projecting: (name: string) => `កំពុងបញ្ចាំងទៅ ${name}`,
    hint: 'ត្រូវប្រាកដថាឧបករណ៍ទាំងពីរភ្ជាប់ Wi-Fi ឬ Hotspot តែមួយ និងបានបើកកម្មវិធីនេះ។',
    cancel: 'បោះបង់',
    stop: 'បញ្ឈប់',
    help: 'ជំនួយ',
    disconnect: 'ផ្តាច់',
    helpTitle: 'ជំនួយ',
    helpDesc:
      'ដំឡើង ឬបើកកម្មវិធីនេះលើ Android TV, ទូរសព្ទ, Tablet ឬកុំព្យូទ័រ លើ Wi-Fi តែមួយ។ ឈ្មោះឧបករណ៍នឹងបង្ហាញដោយស្វ័យប្រវត្តិ — ចុចលើឈ្មោះដើម្បីបញ្ចាំងភ្លាម។',
    thisDevice: 'ឈ្មោះឧបករណ៍នេះ',
    save: 'រក្សាទុក',
    systemCast: 'បើក Wireless Projection របស់ទូរសព្ទ',
    installApp: 'ដំឡើង App',
    downloadApk: 'ទាញយកគម្រោង APK (.ZIP)',
    close: 'បិទ',
    langSwitch: 'English',
    unsupportedCast: 'សូមដំឡើង APK លើទូរសព្ទ ឬប្រើ Wireless Projection របស់ប្រព័ន្ធ',
    receivingFrom: (name: string) => `កំពុងបង្ហាញពី ${name}`,
    stoppedMsg: 'បានបញ្ឈប់ការបញ្ចាំង',
    fitMode: 'សមល្មម',
    coverMode: 'ពេញអេក្រង់',
    stretchMode: 'ពន្លាតពេញ',
    zoomIn: 'ពង្រីក',
    zoomOut: 'បង្រួម',
    resetZoom: 'កំណត់ដើម',
    hideBar: 'លាក់របា',
    showBar: 'បង្ហាញរបា',
    barHiddenHint: 'ចុចអេក្រង់ ឬប៊ូតុង 👁 ដើម្បីបង្ហាញរបា',
    mutedMsg: 'បានបិទសំឡេង',
    unmutedMsg: 'បានបើកសំឡេង',
    fullscreenOn: 'ពេញអេក្រង់',
    fullscreenOff: 'បង្ហាញរបាប្រព័ន្ធ',
    fullscreenUnsupported: 'ឧបករណ៍នេះកំពុងបង្ហាញពេញអេក្រង់រួចហើយ',
    usbBtn: 'USB ដោតប្រើ',
    pcInstallBtn: 'កុំព្យូទ័រ / Browser',
    usbModalTitle: 'ភ្ជាប់តាម USB (ដោតដំណើរការ)',
    usbConnected: (name: string) => `បានភ្ជាប់ USB: ${name}`,
    usbTetherActive: 'USB Tethering កំពុងដំណើរការ — ល្បឿនលឿនបំផុត',
    usbNotConnected: 'មិនទាន់មានខ្សែ USB ភ្ជាប់ទេ — សូមដោតខ្សែ USB',
    usbCheckBtn: 'ស្វែងរក / ភ្ជាប់ USB ភ្លាម',
    usbTetherBtn: 'បើក USB Tethering លើឧបករណ៍',
    usbDownloadLauncher: 'ទាញយកកម្មវិធីកុំព្យូទ័រ & USB (.ZIP)',
    pcZipShort: 'ទាញយក PC (.ZIP)',
    savedDownloads: 'បានរក្សាទុកក្នុង Downloads: AirCast-PC-USB-Launcher.zip',
    usbStep1: '១. ងាយបំផុត (មិនបាច់ Wi-Fi): ដោតខ្សែ USB ពីទូរសព្ទ/Tablet ទៅកុំព្យូទ័រ រួចបើក "USB Tethering" — ភ្ជាប់ភ្លាម!',
    usbStep2: '២. ដោតដំណើរការស្វ័យប្រវត្តិ (ADB): ទាញយក USB Launcher (.ZIP) ខាងក្រោម ដើម្បីដោតខ្សែភ្លាមបើកភ្លាម។',
    usbDirectReady: 'រកឃើញឧបករណ៍ USB រួចរាល់ — កំពុងភ្ជាប់...',
    usbDirectNotFound: 'ដោតខ្សែ USB រួចបើក USB Tethering ឬដំណើរការ USB Launcher លើកុំព្យូទ័រ',
    usbDetectedToast: (name: string) => `បានដោត USB: ${name}`,
    usbRemovedToast: 'បានដកខ្សែ USB',
    pcGuideToast: 'ចុចរូប Install នៅចុងរបា URL ក្នុង Chrome/Edge ឬទាញយក .ZIP ខាងក្រោម',
    iosInstallHint: 'លើ iPhone/iPad៖ ចុច Share → Add to Home Screen',
    alreadyInstalled: 'បានដំឡើងជាកម្មវិធីរួចរាល់',
    castPcToPhone: 'បញ្ចាំងអេក្រង់កុំព្យូទ័រ → ទូរសព្ទ',
    targetPhoneIp: 'IP ទូរសព្ទ / Tablet (USB ឬ Wi-Fi)',
    targetPhoneMissing: 'សូមវាយ IP ទូរសព្ទ (ឧ. 192.168.42.129:3000) ហើយបើក AirCast លើទូរសព្ទ',
    castPcStarted: (name: string) => `កំពុងបញ្ចាំងអេក្រង់ PC ទៅ ${name}`,
    downloadExe: 'ទាញយក AirCast-PC.exe (Windows)',
    exeShort: 'ទាញយក .EXE',
    httpBlockedCast:
      'Browser លើ HTTP ធម្មតាមិនអនុញ្ញាតចាប់អេក្រង់ទេ — សូមទាញយក AirCast-PC.exe ឬបើកតាម 127.0.0.1:3000',
    createShortcut: 'បង្កើត Shortcut លើ Desktop',
    shortcutCreated: 'បានបង្កើត Shortcut "AirCast PC" លើ Desktop រួចរាល់',
    shortcutFailed: 'មិនអាចបង្កើត Shortcut លើ Desktop បានទេ',
    fpsFast: '60 FPS (USB លឿន)',
    fpsHd: 'HD 1080p (ច្បាស់)',
    touchCtrlOn: 'Touch/Mouse: បើក',
    touchCtrlOff: 'Touch/Mouse: បិទ',
    autoUsbOn: 'ភ្ជាប់ USB ស្វ័យប្រវត្តិ: បើក',
    autoUsbOff: 'ភ្ជាប់ USB ស្វ័យប្រវត្តិ: បិទ',
    selectMonitor: 'អេក្រង់កុំព្យូទ័រ (Monitor)',
    touchModeOn: 'បើកបញ្ជា Touch/Mouse លើកុំព្យូទ័រ',
    touchModeOff: 'បិទបញ្ជា Touch/Mouse',
    receiveModeBtn: 'ចាំទទួលការបញ្ចាំង',
    receiveModeTitle: 'ចាំទទួលការបញ្ចាំង',
    waitingExternal: 'កំពុងចាំទទួលពីឧបករណ៍ខាងក្រៅ...',
    showToExternal: 'ឈ្មោះនេះនឹងបង្ហាញទៅឧបករណ៍ខាងក្រៅដែលប្រើ AirCast ឬបើកតំណខាងក្រោម។',
    pairingPin: 'លេខកូដ PIN ផ្គូផ្គង',
    localAddress: 'អាសយដ្ឋានបើកលើឧបករណ៍ខាងក្រៅ',
    copyBtn: 'ចម្លង',
    copiedMsg: 'បានចម្លងរួចរាល់',
    audioBufferLabel: 'សំឡេង & ភាពរលូន',
    audioSmooth: 'រលូន (គ្មានអាក់)',
    audioLowLatency: 'USB លឿន (Low Latency)',
    miracastBtn: 'Miracast',
    miracastTitle: 'Miracast (Wireless Display)',
    miracastOpenBtn: 'បើក Wireless Display / Miracast',
    miracastStep1: 'លើ Windows: ចុច Win + K (ឬ Win + P) ឬបើក Settings → System → Projecting to this PC។',
    miracastStep2: 'លើ Android: បើក Cast / Smart View / Wireless Display ដើម្បីភ្ជាប់អេក្រង់ផ្ទាល់។',
    miracastBrowserHint: 'ក្នុង Browser មិនអាចបើកម៉ឺនុយ Miracast ដោយផ្ទាល់បានទេ — សូមដំឡើង APK ឬ AirCast-PC.exe ឬបើកតាម Settings ឧបករណ៍។',
    bluetoothBtn: 'Bluetooth',
    bluetoothTitle: 'ភ្ជាប់តាម Bluetooth',
    bluetoothOpenSettings: 'បើកការកំណត់ Bluetooth',
    bluetoothTetherBtn: 'បើក Bluetooth Tethering',
    bluetoothScanWeb: 'ស្វែងរកឧបករណ៍ Bluetooth (Web)',
    bluetoothPairedLabel: 'ឧបករណ៍ Bluetooth ដែលបានភ្ជាប់',
    bluetoothEmpty: 'មិនទាន់រកឃើញឧបករណ៍ Bluetooth ដែលបានផ្គូផ្គងទេ',
    bluetoothPairedTag: 'បានផ្គូផ្គង',
    bluetoothConnectedToast: (name: string) => `បានជ្រើស Bluetooth: ${name}`,
    bluetoothNote:
      'Bluetooth សមស្របសម្រាប់សំឡេង និង Bluetooth Tethering (ចែករំលែក IP ក្នុងតំបន់)។ ដោយសារល្បឿន Bluetooth តូច សូមប្រើ Wi-Fi / Hotspot / USB / Miracast សម្រាប់វីដេអូអេក្រង់ HD រលូន។',
    bluetoothUnsupported: 'Browser នេះមិនគាំទ្រ Web Bluetooth ទេ — សូមបើកការកំណត់ Bluetooth របស់ឧបករណ៍។',
    dlnaReadyLabel: 'DLNA រួចរាល់ — អាចបញ្ចាំងវីដេអូ/រូបភាពពី App ខាងក្រៅបាន',
    receiveHint:
      'ឈ្មោះនេះបង្ហាញលើឧបករណ៍ AirCast (Wi-Fi/Hotspot/USB) និងកម្មវិធី DLNA។',
  },
  en: {
    title: 'Wireless Projection',
    searching: 'Searching for devices...',
    foundMany: (n: number) => `${n} device${n === 1 ? '' : 's'} found — tap to cast`,
    connecting: (name: string) => `Connecting to ${name}...`,
    projecting: (name: string) => `Projecting to ${name}`,
    hint: 'Make sure both devices are on the same Wi-Fi or Hotspot with projection open.',
    cancel: 'Cancel',
    stop: 'Stop',
    help: 'Help',
    disconnect: 'Disconnect',
    helpTitle: 'Help',
    helpDesc:
      'Open this app on your Android TV, phone, tablet, or computer on the same Wi-Fi. Nearby devices appear automatically — tap a name to start mirroring.',
    thisDevice: 'This device name',
    save: 'Save',
    systemCast: 'Open System Wireless Projection',
    installApp: 'Install App',
    downloadApk: 'Download APK Project (.ZIP)',
    close: 'Close',
    langSwitch: 'ភាសាខ្មែរ',
    unsupportedCast: 'Install the APK on mobile or use system Wireless Projection to cast out.',
    receivingFrom: (name: string) => `Mirroring from ${name}`,
    stoppedMsg: 'Projection stopped',
    fitMode: 'Fit',
    coverMode: 'Fill',
    stretchMode: 'Stretch',
    zoomIn: 'Zoom In',
    zoomOut: 'Zoom Out',
    resetZoom: 'Reset Zoom',
    hideBar: 'Hide bar',
    showBar: 'Show bar',
    barHiddenHint: 'Tap screen or press 👁 to show bar',
    mutedMsg: 'Muted',
    unmutedMsg: 'Sound on',
    fullscreenOn: 'Fullscreen on',
    fullscreenOff: 'System bars shown',
    fullscreenUnsupported: 'Fullscreen already active',
    usbBtn: 'USB Plug & Play',
    pcInstallBtn: 'PC / Browser App',
    usbModalTitle: 'USB Plug & Play',
    usbConnected: (name: string) => `USB connected: ${name}`,
    usbTetherActive: 'USB Tethering active — ultra-low latency',
    usbNotConnected: 'No USB cable detected — plug in USB cable',
    usbCheckBtn: 'Detect / Connect USB Now',
    usbTetherBtn: 'Open USB Tethering Settings',
    usbDownloadLauncher: 'Download PC & USB Launcher (.ZIP)',
    pcZipShort: 'Get PC (.ZIP)',
    savedDownloads: 'Saved to Downloads: AirCast-PC-USB-Launcher.zip',
    usbStep1: '1. Zero-setup (no Wi-Fi): Plug USB cable phone/tablet to PC and turn ON "USB Tethering" — connects instantly.',
    usbStep2: '2. Auto Plug & Play (ADB): Download the USB Launcher (.ZIP) below to auto-open on every USB plug-in.',
    usbDirectReady: 'USB device ready — connecting...',
    usbDirectNotFound: 'Plug in USB and enable USB Tethering or run the PC USB Launcher.',
    usbDetectedToast: (name: string) => `USB connected: ${name}`,
    usbRemovedToast: 'USB disconnected',
    pcGuideToast: 'Click the Install icon in Chrome/Edge address bar or download the .ZIP below.',
    iosInstallHint: 'On iPhone/iPad: tap Share → Add to Home Screen',
    alreadyInstalled: 'App is already installed',
    castPcToPhone: 'Cast Computer Screen → Phone',
    targetPhoneIp: 'Phone / Tablet IP (USB or Wi-Fi)',
    targetPhoneMissing: 'Enter phone IP (e.g. 192.168.42.129:3000) and keep AirCast open on phone',
    castPcStarted: (name: string) => `Casting PC screen to ${name}`,
    downloadExe: 'Download AirCast-PC.exe (Windows)',
    exeShort: 'Get .EXE',
    httpBlockedCast:
      'Browsers block screen capture over plain LAN HTTP — download AirCast-PC.exe or open via 127.0.0.1:3000',
    createShortcut: 'Create Desktop Shortcut',
    shortcutCreated: 'Created "AirCast PC" shortcut on Desktop',
    shortcutFailed: 'Could not create Desktop shortcut',
    fpsFast: '60 FPS (Fast USB)',
    fpsHd: 'HD 1080p (Sharp)',
    touchCtrlOn: 'Touch/Mouse: ON',
    touchCtrlOff: 'Touch/Mouse: OFF',
    autoUsbOn: 'Auto USB Connect: ON',
    autoUsbOff: 'Auto USB Connect: OFF',
    selectMonitor: 'PC Monitor',
    touchModeOn: 'PC Touch/Mouse control ON',
    touchModeOff: 'PC Touch/Mouse control OFF',
    receiveModeBtn: 'Receive Mode',
    receiveModeTitle: 'Waiting for External Cast',
    waitingExternal: 'Waiting for external devices...',
    showToExternal: 'This name is broadcast to external AirCast devices and shown at the local URL below.',
    pairingPin: 'Pairing PIN',
    localAddress: 'Local address for external devices',
    copyBtn: 'Copy',
    copiedMsg: 'Copied',
    audioBufferLabel: 'Audio buffering',
    audioSmooth: 'Smooth (No stutter)',
    audioLowLatency: 'USB Low-Latency',
    miracastBtn: 'Miracast',
    miracastTitle: 'Miracast (Wireless Display)',
    miracastOpenBtn: 'Open Wireless Display / Miracast',
    miracastStep1: 'On Windows: press Win + K (or Win + P), or open Settings → System → Projecting to this PC.',
    miracastStep2: 'On Android: open Cast / Smart View / Wireless Display to mirror directly.',
    miracastBrowserHint: 'Browsers cannot open system Miracast directly — install the APK or AirCast-PC.exe, or open your device settings.',
    bluetoothBtn: 'Bluetooth',
    bluetoothTitle: 'Bluetooth Connection',
    bluetoothOpenSettings: 'Open Bluetooth Settings',
    bluetoothTetherBtn: 'Open Bluetooth Tethering',
    bluetoothScanWeb: 'Scan Bluetooth Device (Web)',
    bluetoothPairedLabel: 'Paired Bluetooth devices',
    bluetoothEmpty: 'No paired Bluetooth devices found yet',
    bluetoothPairedTag: 'Paired',
    bluetoothConnectedToast: (name: string) => `Selected Bluetooth: ${name}`,
    bluetoothNote:
      'Bluetooth works well for audio pairing and Bluetooth Tethering (local IP sharing). For smooth HD screen video, use Wi-Fi / Hotspot / USB / Miracast.',
    bluetoothUnsupported: 'Web Bluetooth is not supported in this browser — open your device Bluetooth settings.',
    dlnaReadyLabel: 'DLNA ready — cast video/photos from external apps',
    receiveHint:
      'This name appears on AirCast (Wi-Fi/Hotspot/USB) and DLNA apps.',
  },
};

function getDeviceIcon(type: string) {
  switch (type) {
    case 'tv':
      return Tv;
    case 'tablet':
      return Tablet;
    case 'phone':
      return Smartphone;
    default:
      return Laptop;
  }
}

export default function App() {
  const [lang, setLang] = useState<Lang>('km');
  const [selfPin] = useState<string>(() => generatePin());
  const [deviceKind] = useState(() => detectDeviceKind());
  const [deviceName, setDeviceName] = useState<string>(() => {
    const saved = loadSavedReceiverName(detectDeviceKind());
    if (
      typeof window !== 'undefined' &&
      window.AirCastDesktop?.getDeviceName &&
      !localStorage.getItem('aircast_receiver_name')
    ) {
      return window.AirCastDesktop.getDeviceName() || saved;
    }
    return saved;
  });
  const [draftName, setDraftName] = useState(deviceName);
  const [showHelp, setShowHelp] = useState(false);
  const [showUsbPanel, setShowUsbPanel] = useState(false);
  const [showReceivePanel, setShowReceivePanel] = useState(false);
  const [showMiracastPanel, setShowMiracastPanel] = useState(false);
  const [showBluetoothPanel, setShowBluetoothPanel] = useState(false);
  const [btDevices, setBtDevices] = useState<string[]>([]);
  const [btBusy, setBtBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState('');
  const [usbConnected, setUsbConnected] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    if (params.get('usb') === '1') return true;
    try {
      return Boolean(window.AndroidTVBridge?.isUsbConnected?.());
    } catch {
      return false;
    }
  });
  const [usbTethering, setUsbTethering] = useState(false);
  const [usbDeviceName, setUsbDeviceName] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    if (params.get('usb') === '1') return 'USB Direct';
    try {
      return window.AndroidTVBridge?.getUsbDeviceName?.() || '';
    } catch {
      return '';
    }
  });
  const [downloadingUsbZip, setDownloadingUsbZip] = useState(false);
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [udpPeers, setUdpPeers] = useState<DiscoveredPeer[]>([]);
  const [latestSignal, setLatestSignal] = useState<SignalMessage | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Sending state
  const [castState, setCastState] = useState<'idle' | 'connecting' | 'casting'>('idle');
  const [targetName, setTargetName] = useState('');
  const [nativeCasting, setNativeCasting] = useState(false);
  const [targetPhoneIp, setTargetPhoneIp] = useState<string>(() => {
    try {
      return localStorage.getItem('aircast_last_addr') || '';
    } catch {
      return '';
    }
  });
  const [pcFpsMode, setPcFpsMode] = useState<'fast60' | 'hd1080' | 'saver'>(() => {
    try {
      const saved = localStorage.getItem('aircast_pc_fps');
      if (saved === 'hd1080' || saved === 'saver') return saved;
      return 'fast60';
    } catch {
      return 'fast60';
    }
  });
  const [audioBufferMode, setAudioBufferMode] = useState<'smooth' | 'low'>(() => {
    try {
      return localStorage.getItem('aircast_audio_buf') === 'low' ? 'low' : 'smooth';
    } catch {
      return 'smooth';
    }
  });
  const audioBufferModeRef = useRef<'smooth' | 'low'>(audioBufferMode);
  const [pcTouchControl, setPcTouchControl] = useState<boolean>(() => {
    try {
      return localStorage.getItem('aircast_pc_touch') !== '0';
    } catch {
      return true;
    }
  });
  const [autoConnectUsb, setAutoConnectUsb] = useState<boolean>(() => {
    try {
      return localStorage.getItem('aircast_auto_usb') === '1';
    } catch {
      return false;
    }
  });
  const [pcDisplays, setPcDisplays] = useState<
    Array<{ id: string; name: string; width: number; height: number }>
  >([]);
  const [selectedDisplayId, setSelectedDisplayId] = useState<string>('');
  const lastAutoUsbPinRef = useRef<string>('');

  // Receiving state (auto fullscreen when another device casts here)
  const [receiveMode, setReceiveMode] = useState<'idle' | 'webrtc' | 'mjpeg' | 'dlna'>('idle');
  const [receiveFrom, setReceiveFrom] = useState('');
  const [mjpegUrl, setMjpegUrl] = useState('');
  const [dlnaUrl, setDlnaUrl] = useState('');
  const [dlnaMediaKind, setDlnaMediaKind] = useState<'video' | 'image' | 'audio'>('video');
  const [audioStreamUrl, setAudioStreamUrl] = useState('');
  const [remoteControlUrl, setRemoteControlUrl] = useState('');
  const [touchMode, setTouchMode] = useState<boolean>(false);
  const receiveImgRef = useRef<HTMLImageElement | null>(null);
  const dlnaVideoRef = useRef<HTMLVideoElement | null>(null);
  const dlnaAudioRef = useRef<HTMLAudioElement | null>(null);
  const touchStateRef = useRef<{
    down: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    lastTapAt: number;
    lastMoveAt: number;
    lastScrollY: number;
    twoFinger: boolean;
  }>({
    down: false,
    moved: false,
    startX: 0,
    startY: 0,
    lastTapAt: 0,
    lastMoveAt: 0,
    lastScrollY: 0,
    twoFinger: false,
  });
  const [audioMeta, setAudioMeta] = useState<{ sampleRate: number; channels: number }>({
    sampleRate: 44100,
    channels: 2,
  });
  const audioMetaRef = useRef<{ sampleRate: number; channels: number }>({
    sampleRate: 44100,
    channels: 2,
  });
  const [isMuted, setIsMuted] = useState(false);
  const [displayMode, setDisplayMode] = useState<'contain' | 'cover' | 'fill'>(() => {
    try {
      const saved = localStorage.getItem('aircast_display_mode');
      if (saved === 'contain' || saved === 'cover' || saved === 'fill') return saved;
    } catch {
      // ignore storage error
    }
    return 'contain';
  });
  const [displayZoom, setDisplayZoom] = useState<number>(1);
  const [showToolbar, setShowToolbar] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.AndroidTVBridge?.isImmersiveFullscreen) {
      try {
        return Boolean(window.AndroidTVBridge.isImmersiveFullscreen());
      } catch {
        return true;
      }
    }
    return false;
  });
  const [downloadingZip, setDownloadingZip] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const hideBtnRef = useRef<HTMLButtonElement | null>(null);
  const restoreBtnRef = useRef<HTMLButtonElement | null>(null);
  const receiveVideoRef = useRef<HTMLVideoElement | null>(null);
  const receiveStreamRef = useRef<MediaStream | null>(null);
  const [receiveStreamVersion, setReceiveStreamVersion] = useState(0);
  const sendStreamRef = useRef<MediaStream | null>(null);
  const sendPcRef = useRef<RTCPeerConnection | null>(null);
  const receivePcRef = useRef<RTCPeerConnection | null>(null);
  const directCastActiveRef = useRef<boolean>(false);
  const directCastTargetRef = useRef<{ base: string; pin: string } | null>(null);
  const directCastVideoRef = useRef<HTMLVideoElement | null>(null);
  const directCastAudioCtxRef = useRef<AudioContext | null>(null);
  const directCastProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const directCastAudioQueueRef = useRef<ArrayBuffer[]>([]);
  const directCastTimerRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const isMutedRef = useRef<boolean>(false);
  const audioAbortRef = useRef<AbortController | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const isAndroidApp =
    typeof window !== 'undefined' && Boolean(window.AndroidTVBridge);
  const isDesktopApp =
    typeof window !== 'undefined' && Boolean(window.AirCastDesktop?.isDesktopApp);
  const canNativeCast =
    typeof window !== 'undefined' &&
    typeof window.AndroidTVBridge?.startNativeScreenCast === 'function';
  const supportsDisplayMedia =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
  const pcExeDownloadUrl =
    'https://github.com/peighte-alt/castapp/releases/latest/download/AirCast-PC.exe';

  const t = COPY[lang];

  const showToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    setToast({ id: Date.now(), text, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  const handleSignal = useCallback((msg: SignalMessage) => {
    if (msg.type === 'rooms:list') return;
    setLatestSignal(msg);
  }, []);

  const { connected: wsConnected, rooms, send: sendSignal } =
    useSignalingSocket(handleSignal);

  // Fetch local network info when backed by Express or LocalLanServer
  useEffect(() => {
    if (window.location.hostname === 'appassets.androidplatform.net') return;
    fetch('/api/network-info')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: NetworkInfo | null) => {
        if (data) {
          setNetworkInfo(data);
          // Detect common USB tethering subnets automatically (Android RNDIS / Windows ICS / iOS USB)
          const hasUsbSubnet = data.ips?.some(
            (ip) =>
              ip.startsWith('192.168.42.') ||
              ip.startsWith('192.168.43.') ||
              ip.startsWith('192.168.137.') ||
              ip.startsWith('172.20.10.')
          );
          if (hasUsbSubnet) {
            setUsbTethering(true);
            setUsbConnected(true);
          }
        }
      })
      .catch(() => {});
  }, []);

  // Listen for USB plug/unplug events from Android APK bridge & browser WebUSB
  useEffect(() => {
    const onNativeUsb = (event: Event) => {
      const custom = event as CustomEvent<{
        connected?: boolean;
        tethering?: boolean;
        deviceName?: string;
      }>;
      const connected = Boolean(custom.detail?.connected);
      const tethering = Boolean(custom.detail?.tethering);
      const name = custom.detail?.deviceName || 'USB Device';
      setUsbConnected(connected);
      setUsbTethering(tethering);
      setUsbDeviceName(connected ? name : '');
      showToast(connected ? t.usbDetectedToast(name) : t.usbRemovedToast, connected ? 'success' : 'info');
    };
    window.addEventListener('aircast:usb-state', onNativeUsb);

    type WebUsbDevice = { productName?: string; manufacturerName?: string };
    type WebUsbApi = {
      getDevices: () => Promise<WebUsbDevice[]>;
      requestDevice: (opts: { filters: Array<Record<string, unknown>> }) => Promise<WebUsbDevice>;
      addEventListener: (name: string, fn: (e: { device?: WebUsbDevice }) => void) => void;
      removeEventListener: (name: string, fn: (e: { device?: WebUsbDevice }) => void) => void;
    };
    const usbApi = (navigator as unknown as { usb?: WebUsbApi }).usb;

    const onUsbConnect = (e: { device?: WebUsbDevice }) => {
      const label = e.device?.productName || e.device?.manufacturerName || 'USB Device';
      setUsbConnected(true);
      setUsbDeviceName(label);
      showToast(t.usbDetectedToast(label), 'success');
    };
    const onUsbDisconnect = () => {
      setUsbConnected(false);
      setUsbDeviceName('');
      showToast(t.usbRemovedToast, 'info');
    };

    if (usbApi) {
      usbApi
        .getDevices()
        .then((list) => {
          if (list.length > 0) {
            const label = list[0].productName || list[0].manufacturerName || 'USB Device';
            setUsbConnected(true);
            setUsbDeviceName(label);
          }
        })
        .catch(() => {});
      usbApi.addEventListener('connect', onUsbConnect);
      usbApi.addEventListener('disconnect', onUsbDisconnect);
    }

    return () => {
      window.removeEventListener('aircast:usb-state', onNativeUsb);
      if (usbApi) {
        usbApi.removeEventListener('connect', onUsbConnect);
        usbApi.removeEventListener('disconnect', onUsbDisconnect);
      }
    };
  }, [showToast, t.usbDetectedToast, t.usbRemovedToast]);

  // Announce this device on WebSocket signaling server
  useEffect(() => {
    if (!wsConnected) return;
    sendSignal({
      type: 'room:register',
      pin: selfPin,
      name: deviceName,
      deviceType: deviceKind,
    });
  }, [wsConnected, selfPin, deviceName, deviceKind, sendSignal]);

  // Announce this device via UDP broadcast (Android APK & Windows .exe)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.AndroidTVBridge?.updateDiscoveryInfo?.(deviceName, deviceKind, selfPin);
    window.AirCastDesktop?.updateDiscoveryInfo?.(deviceName, deviceKind, selfPin);
  }, [deviceName, deviceKind, selfPin]);

  // Poll UDP-discovered peers every 1s (Android APK, Windows .exe, or local PC server)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const poll = async () => {
      try {
        if (window.AndroidTVBridge?.getDiscoveredPeersJson) {
          const raw = window.AndroidTVBridge.getDiscoveredPeersJson() || '[]';
          const parsed = JSON.parse(raw) as Array<{
            id: string;
            name: string;
            deviceType: string;
            ip: string;
            port: number;
            pin: string;
            serverUrl: string;
          }>;
          if (Array.isArray(parsed)) {
            setUdpPeers(
              parsed.map((p) => ({
                id: p.id,
                name: p.name,
                deviceType: p.deviceType || 'tv',
                ip: p.ip,
                port: p.port,
                pin: p.pin,
                serverUrl: p.serverUrl,
                source: 'udp' as const,
              }))
            );
          }
          return;
        }
        if (window.AirCastDesktop?.getPeers) {
          const list = await window.AirCastDesktop.getPeers();
          if (Array.isArray(list)) {
            setUdpPeers(
              list.map((p) => ({
                id: p.id,
                name: p.name,
                deviceType: p.deviceType || 'tv',
                ip: p.ip,
                port: p.port,
                pin: p.pin,
                serverUrl: p.serverUrl,
                source: 'udp' as const,
                usb: Boolean(p.usb),
              }))
            );
            const usbFound = list.find((p) => p.usb);
            if (usbFound) {
              setUsbConnected(true);
              setUsbDeviceName(usbFound.name.replace(/\s*\(USB\)\s*$/i, ''));
            }
          }
          return;
        }
      } catch {
        // ignore poll error
      }
    };
    poll();
    const timer = window.setInterval(poll, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Listen for native Android MediaProjection casting state events
  useEffect(() => {
    if (!canNativeCast) return;
    if (window.AndroidTVBridge?.isNativeScreenCasting?.()) {
      setNativeCasting(true);
      setCastState('casting');
    }
    const onNativeState = (event: Event) => {
      const custom = event as CustomEvent<{ state?: string; message?: string; pin?: string }>;
      const st = custom.detail?.state || 'idle';
      if (st === 'active') {
        setNativeCasting(true);
        setCastState('casting');
      } else if (st === 'error') {
        setNativeCasting(false);
        setCastState('idle');
        setTargetName('');
        showToast(custom.detail?.message || t.stoppedMsg, 'error');
      } else {
        setNativeCasting(false);
        setCastState('idle');
        setTargetName('');
      }
    };
    window.addEventListener('aircast:native-cast-state', onNativeState);
    return () => window.removeEventListener('aircast:native-cast-state', onNativeState);
  }, [canNativeCast, showToast, t.stoppedMsg]);

  // Merge UDP-discovered peers + WebSocket rooms (exclude self)
  const devices = useMemo<DiscoveredPeer[]>(() => {
    const map = new Map<string, DiscoveredPeer>();
    for (const peer of udpPeers) {
      if (peer.pin && peer.pin === selfPin) continue;
      map.set(peer.pin || peer.id, peer);
    }
    for (const room of rooms) {
      if (room.pin === selfPin) continue;
      if (!map.has(room.pin)) {
        map.set(room.pin, {
          id: `ws-${room.pin}`,
          name: room.name,
          deviceType: room.deviceType || 'tv',
          pin: room.pin,
          serverUrl:
            networkInfo?.primaryOrigin && !networkInfo.primaryOrigin.includes('127.0.0.1')
              ? networkInfo.primaryOrigin
              : window.location.origin,
          source: 'ws',
          busy: room.busy,
        });
      }
    }
    return Array.from(map.values());
  }, [udpPeers, rooms, selfPin, networkInfo]);

  const stopPcmAudio = useCallback(() => {
    if (audioAbortRef.current) {
      audioAbortRef.current.abort();
      audioAbortRef.current = null;
    }
    gainNodeRef.current = null;
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, []);

  const stopReceiving = useCallback(() => {
    stopPcmAudio();
    if (receivePcRef.current) {
      receivePcRef.current.close();
      receivePcRef.current = null;
    }
    receiveStreamRef.current = null;
    if (receiveVideoRef.current) {
      receiveVideoRef.current.srcObject = null;
    }
    if (receiveMode === 'mjpeg') {
      fetch(`/api/mirror/stop?pin=${encodeURIComponent(selfPin)}&by=receiver`, {
        method: 'POST',
      }).catch(() => {});
    }
    if (dlnaVideoRef.current) {
      dlnaVideoRef.current.pause();
      dlnaVideoRef.current.removeAttribute('src');
    }
    if (dlnaAudioRef.current) {
      dlnaAudioRef.current.pause();
      dlnaAudioRef.current.removeAttribute('src');
    }
    setMjpegUrl('');
    setDlnaUrl('');
    setAudioStreamUrl('');
    setShowToolbar(true);
    setReceiveMode('idle');
    setReceiveFrom('');
  }, [receiveMode, selfPin, stopPcmAudio]);

  const stopDirectPcCast = useCallback((notifyServer = false) => {
    directCastActiveRef.current = false;
    directCastAudioQueueRef.current = [];
    if (directCastTimerRef.current) {
      window.clearTimeout(directCastTimerRef.current);
      directCastTimerRef.current = null;
    }
    if (directCastProcessorRef.current) {
      try {
        directCastProcessorRef.current.disconnect();
      } catch {
        // ignore
      }
      directCastProcessorRef.current = null;
    }
    if (directCastAudioCtxRef.current) {
      directCastAudioCtxRef.current.close().catch(() => {});
      directCastAudioCtxRef.current = null;
    }
    if (directCastVideoRef.current) {
      directCastVideoRef.current.srcObject = null;
      directCastVideoRef.current = null;
    }
    const target = directCastTargetRef.current;
    directCastTargetRef.current = null;
    if (notifyServer && target) {
      fetch(
        `${target.base}/api/mirror/stop?pin=${encodeURIComponent(target.pin)}&by=sender`,
        { method: 'POST' }
      ).catch(() => {});
    }
  }, []);

  const stopCasting = useCallback(() => {
    stopDirectPcCast(true);
    if (nativeCasting || window.AndroidTVBridge?.isNativeScreenCasting?.()) {
      window.AndroidTVBridge?.stopNativeScreenCast?.();
      setNativeCasting(false);
    }
    if (sendStreamRef.current) {
      sendStreamRef.current.getTracks().forEach((tr) => tr.stop());
      sendStreamRef.current = null;
    }
    if (sendPcRef.current) {
      sendPcRef.current.close();
      sendPcRef.current = null;
    }
    setCastState('idle');
    setTargetName('');
    sendSignal({ type: 'room:leave' });
  }, [nativeCasting, sendSignal, stopDirectPcCast]);

  // Handle incoming WebSocket signaling for both sending and receiving
  useEffect(() => {
    if (!latestSignal) return;

    // 1. Receiving native Android MJPEG video + PCM16 audio stream
    if (latestSignal.type === 'mirror:started') {
      const senderLabel = latestSignal.senderName || 'Android Phone';
      const streamPath =
        latestSignal.streamUrl || `/api/mirror/stream?pin=${encodeURIComponent(selfPin)}`;
      const sep = streamPath.includes('?') ? '&' : '?';
      setMjpegUrl(`${streamPath}${sep}t=${Date.now()}`);
      if (latestSignal.audioUrl) {
        if (latestSignal.sampleRate || latestSignal.channels) {
          const nextMeta = {
            sampleRate: latestSignal.sampleRate || 44100,
            channels: latestSignal.channels === 1 ? 1 : 2,
          };
          audioMetaRef.current = nextMeta;
          setAudioMeta(nextMeta);
        }
        setAudioStreamUrl((prev) => prev || latestSignal.audioUrl || '');
      }
      if (latestSignal.controlUrl) {
        setRemoteControlUrl(latestSignal.controlUrl);
        setTouchMode(deviceKind !== 'computer');
      } else {
        setRemoteControlUrl('');
        setTouchMode(false);
      }
      setReceiveMode('mjpeg');
      setReceiveFrom(senderLabel);
      setShowToolbar(true);
      setShowHelp(false);
      setShowReceivePanel(false);
      return;
    }

    if (latestSignal.type === 'mirror:audio-started') {
      const url =
        latestSignal.audioUrl || `/api/mirror/audio-stream?pin=${encodeURIComponent(selfPin)}`;
      const nextMeta = {
        sampleRate: latestSignal.sampleRate || 44100,
        channels: latestSignal.channels === 1 ? 1 : 2,
      };
      audioMetaRef.current = nextMeta;
      setAudioMeta(nextMeta);
      setAudioStreamUrl((prev) => {
        if (prev && prev.split('?')[0] === url.split('?')[0] && prev.includes('sr=')) {
          return prev;
        }
        return url;
      });
      return;
    }

    if (latestSignal.type === 'mirror:stopped') {
      stopPcmAudio();
      setMjpegUrl('');
      setAudioStreamUrl('');
      setRemoteControlUrl('');
      setTouchMode(false);
      setReceiveMode('idle');
      setReceiveFrom('');
      return;
    }

    if (latestSignal.type === 'dlna:play' && latestSignal.url) {
      try {
        const parsed = new URL(latestSignal.url);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
      } catch {
        return;
      }
      stopPcmAudio();
      const kind =
        latestSignal.mediaKind === 'image' || latestSignal.mediaKind === 'audio'
          ? latestSignal.mediaKind
          : 'video';
      setMjpegUrl('');
      setAudioStreamUrl('');
      setRemoteControlUrl('');
      setTouchMode(false);
      setDlnaMediaKind(kind);
      setDlnaUrl(latestSignal.url);
      setReceiveFrom(latestSignal.title || latestSignal.senderName || 'DLNA');
      setReceiveMode('dlna');
      setShowToolbar(true);
      setShowHelp(false);
      setShowReceivePanel(false);
      return;
    }

    if (latestSignal.type === 'dlna:control') {
      const el = dlnaVideoRef.current || dlnaAudioRef.current;
      if (latestSignal.action === 'pause') {
        el?.pause();
      } else if (latestSignal.action === 'play') {
        el?.play().catch(() => {});
      } else if (latestSignal.action === 'stop') {
        el?.pause();
        setDlnaUrl('');
        setReceiveMode('idle');
        setReceiveFrom('');
      }
      return;
    }

    if (latestSignal.type === 'dlna:volume' && typeof latestSignal.volume === 'number') {
      const v = Math.max(0, Math.min(1, latestSignal.volume / 100));
      if (dlnaVideoRef.current) dlnaVideoRef.current.volume = v;
      if (dlnaAudioRef.current) dlnaAudioRef.current.volume = v;
      return;
    }

    if (latestSignal.type === 'dlna:mute' && typeof latestSignal.muted === 'boolean') {
      setIsMuted(latestSignal.muted);
      return;
    }

    // 2. Receiving WebRTC Offer
    if (latestSignal.type === 'signal:offer' && latestSignal.payload) {
      const senderLabel = latestSignal.senderName || 'Device';
      (async () => {
        try {
          if (receivePcRef.current) receivePcRef.current.close();
          const pc = new RTCPeerConnection(RTC_CONFIG);
          receivePcRef.current = pc;

          pc.ontrack = (event) => {
            if (event.streams[0]) {
              receiveStreamRef.current = event.streams[0];
              setReceiveStreamVersion((v) => v + 1);
              setReceiveMode('webrtc');
              setReceiveFrom(senderLabel);
              setShowToolbar(true);
              setShowHelp(false);
            }
          };

          pc.onicecandidate = (event) => {
            if (event.candidate) {
              sendSignal({ type: 'signal:ice', payload: event.candidate.toJSON() });
            }
          };

          pc.onconnectionstatechange = () => {
            if (
              pc.connectionState === 'disconnected' ||
              pc.connectionState === 'failed' ||
              pc.connectionState === 'closed'
            ) {
              if (receivePcRef.current === pc) {
                receiveStreamRef.current = null;
                setReceiveMode('idle');
                setReceiveFrom('');
              }
            }
          };

          await pc.setRemoteDescription(
            new RTCSessionDescription(latestSignal.payload as RTCSessionDescriptionInit)
          );
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendSignal({ type: 'signal:answer', payload: pc.localDescription });
        } catch {
          // ignore negotiation error
        }
      })();
      return;
    }

    // 3. Sender joined receiver room -> send WebRTC Offer
    if (latestSignal.type === 'room:joined') {
      const stream = sendStreamRef.current;
      if (!stream) return;
      (async () => {
        try {
          if (sendPcRef.current) sendPcRef.current.close();
          const pc = new RTCPeerConnection(RTC_CONFIG);
          sendPcRef.current = pc;
          stream.getTracks().forEach((tr) => {
            if (tr.kind === 'video') {
              try {
                tr.contentHint = 'motion';
              } catch {
                // ignore
              }
            }
            const sender = pc.addTrack(tr, stream);
            try {
              const params = sender.getParameters();
              if (!params.encodings || params.encodings.length === 0) {
                params.encodings = [{}];
              }
              if (tr.kind === 'video') {
                params.encodings[0].maxBitrate = 8_000_000;
                params.encodings[0].maxFramerate = 60;
                params.degradationPreference = 'maintain-framerate';
              } else if (tr.kind === 'audio') {
                params.encodings[0].maxBitrate = 192_000;
              }
              sender.setParameters(params).catch(() => {});
            } catch {
              // ignore unsupported parameter tuning
            }
          });

          pc.onicecandidate = (event) => {
            if (event.candidate) {
              sendSignal({ type: 'signal:ice', payload: event.candidate.toJSON() });
            }
          };

          pc.onconnectionstatechange = () => {
            if (pc.connectionState === 'connected') {
              setCastState('casting');
            } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
              stopCasting();
            }
          };

          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sendSignal({
            type: 'signal:offer',
            senderName: deviceName,
            payload: pc.localDescription,
          });
        } catch {
          stopCasting();
        }
      })();
      return;
    }

    if (latestSignal.type === 'room:not-found') {
      stopCasting();
      showToast(t.stoppedMsg, 'warning');
      return;
    }

    if (latestSignal.type === 'signal:answer' && latestSignal.payload && sendPcRef.current) {
      sendPcRef.current
        .setRemoteDescription(
          new RTCSessionDescription(latestSignal.payload as RTCSessionDescriptionInit)
        )
        .catch(() => {});
      return;
    }

    if (latestSignal.type === 'signal:ice' && latestSignal.payload) {
      const candidate = new RTCIceCandidate(latestSignal.payload as RTCIceCandidateInit);
      if (sendPcRef.current) sendPcRef.current.addIceCandidate(candidate).catch(() => {});
      if (receivePcRef.current) receivePcRef.current.addIceCandidate(candidate).catch(() => {});
      return;
    }

    if (latestSignal.type === 'peer:left') {
      if (latestSignal.role === 'sender' && receiveMode === 'webrtc') {
        stopReceiving();
      } else if (latestSignal.role === 'receiver' && castState !== 'idle') {
        stopCasting();
      }
    }
  }, [
    latestSignal,
    selfPin,
    deviceName,
    receiveMode,
    castState,
    sendSignal,
    stopCasting,
    stopReceiving,
    stopPcmAudio,
    showToast,
    t.stoppedMsg,
  ]);

  // Keep mute state applied instantaneously via GainNode without tearing down audio stream
  useEffect(() => {
    isMutedRef.current = isMuted;
    if (gainNodeRef.current) {
      gainNodeRef.current.gain.value = isMuted ? 0 : 1;
    }
    if (!isMuted && audioCtxRef.current?.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
  }, [isMuted]);

  // Sync audio buffer mode ref without tearing down active AudioContext
  useEffect(() => {
    audioBufferModeRef.current = audioBufferMode;
  }, [audioBufferMode]);

  useEffect(() => {
    audioMetaRef.current = audioMeta;
  }, [audioMeta]);

  // Smooth adaptive PCM16 live audio player with anti-click fade & auto-reconnect
  useEffect(() => {
    if (receiveMode !== 'mjpeg' || !audioStreamUrl) {
      stopPcmAudio();
      return;
    }

    const controller = new AbortController();
    audioAbortRef.current = controller;

    const AudioContextCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return;

    const ctx = new AudioContextCtor({ latencyHint: 'interactive' });
    const gainNode = ctx.createGain();
    gainNode.gain.value = isMutedRef.current ? 0 : 1;
    gainNode.connect(ctx.destination);
    audioCtxRef.current = ctx;
    gainNodeRef.current = gainNode;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    let nextStartTime = 0;
    let needsFadeIn = true;

    const runStream = async () => {
      let attempt = 0;
      while (!controller.signal.aborted && attempt <= 6) {
        let leftover = new Uint8Array(0);
        try {
          const sep = audioStreamUrl.includes('?') ? '&' : '?';
          const res = await fetch(`${audioStreamUrl}${sep}t=${Date.now()}`, {
            signal: controller.signal,
            cache: 'no-store',
          });
          if (!res.ok || !res.body) {
            attempt++;
            await new Promise((r) => window.setTimeout(r, 250));
            continue;
          }
          attempt = 0;

          const srHeader = Number(res.headers.get('X-Audio-Sample-Rate'));
          const chHeader = Number(res.headers.get('X-Audio-Channels'));
          const sampleRate =
            srHeader === 48000 || srHeader === 44100 || srHeader === 24000 || srHeader === 16000
              ? srHeader
              : audioMetaRef.current.sampleRate;
          const channels =
            chHeader === 1 || chHeader === 2 ? chHeader : audioMetaRef.current.channels;
          const frameBytes = channels * 2;

          const reader = res.body.getReader();
          while (!controller.signal.aborted) {
            const { value, done } = await reader.read();
            if (done || !value) break;

            const combined =
              leftover.length > 0 ? new Uint8Array(leftover.length + value.length) : value;
            if (leftover.length > 0) {
              combined.set(leftover, 0);
              combined.set(value, leftover.length);
            }

            const usableBytes = combined.length - (combined.length % frameBytes);
            if (usableBytes <= 0) {
              leftover = combined.slice();
              continue;
            }
            leftover = usableBytes < combined.length ? combined.slice(usableBytes) : new Uint8Array(0);

            const totalFrames = usableBytes / frameBytes;
            const view = new DataView(combined.buffer, combined.byteOffset, usableBytes);
            const audioBuf = ctx.createBuffer(channels, totalFrames, sampleRate);

            for (let ch = 0; ch < channels; ch++) {
              const channelData = audioBuf.getChannelData(ch);
              for (let i = 0; i < totalFrames; i++) {
                channelData[i] = view.getInt16(i * frameBytes + ch * 2, true) / 32768;
              }
            }

            // Soft 4ms fade-in after underrun/jump to prevent audible clicks or pops
            if (needsFadeIn) {
              const fadeSamples = Math.min(totalFrames, Math.floor(sampleRate * 0.004));
              for (let ch = 0; ch < channels; ch++) {
                const channelData = audioBuf.getChannelData(ch);
                for (let i = 0; i < fadeSamples; i++) {
                  channelData[i] *= i / fadeSamples;
                }
              }
              needsFadeIn = false;
            }

            if (ctx.state === 'suspended') {
              ctx.resume().catch(() => {});
            }

            const src = ctx.createBufferSource();
            src.buffer = audioBuf;
            src.connect(gainNode);

            const now = ctx.currentTime;
            const isLow = audioBufferModeRef.current === 'low';
            const prebuffer = isLow ? 0.05 : 0.1;
            const maxDrift = isLow ? 0.24 : 0.42;
            const minLead = 0.012;

            if (nextStartTime < now + minLead || nextStartTime - now > maxDrift) {
              nextStartTime = now + prebuffer;
              needsFadeIn = true;
            }
            src.start(nextStartTime);
            nextStartTime += audioBuf.duration;
          }
        } catch {
          if (controller.signal.aborted) break;
        }
        attempt++;
        needsFadeIn = true;
        if (!controller.signal.aborted) {
          await new Promise((r) => window.setTimeout(r, 250));
        }
      }
    };

    runStream();

    return () => {
      controller.abort();
      if (audioAbortRef.current === controller) audioAbortRef.current = null;
      if (gainNodeRef.current === gainNode) gainNodeRef.current = null;
      ctx.close().catch(() => {});
      if (audioCtxRef.current === ctx) audioCtxRef.current = null;
    };
  }, [receiveMode, audioStreamUrl, stopPcmAudio]);

  const startDirectPcCast = async (
    baseUrl: string,
    rawPin: string,
    label: string,
    isUsbTarget = false
  ) => {
    const cleanBase = baseUrl.replace(/\/+$/, '');
    let pin = rawPin.trim();
    if (!pin) {
      try {
        const res = await fetch(`${cleanBase}/api/rooms`, { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as {
            rooms?: Array<{ pin?: string; name?: string }>;
          };
          const room = data.rooms?.find((r) => r.pin && r.pin !== selfPin) || data.rooms?.[0];
          if (room?.pin) pin = room.pin;
        }
      } catch {
        // ignore room lookup failure
      }
    }
    if (!pin) {
      setCastState('idle');
      setTargetName('');
      setTargetPhoneIp(cleanBase);
      setShowUsbPanel(true);
      showToast(t.targetPhoneMissing, 'warning');
      return;
    }

    const useHd = pcFpsMode === 'hd1080';
    const useSaver = pcFpsMode === 'saver';
    const captureWidth = useHd ? 1920 : useSaver ? 854 : 1280;
    const captureHeight = useHd ? 1080 : useSaver ? 480 : 720;
    const targetFps = useHd ? 30 : useSaver ? 30 : 60;
    const maxEdge = useHd ? 1920 : useSaver ? 854 : 1280;
    const jpegQuality = useHd ? 0.82 : useSaver ? 0.62 : isUsbTarget ? 0.72 : 0.74;
    const targetIntervalMs = useHd ? 33 : useSaver ? 33 : isUsbTarget ? 16 : 22;

    let ctrlUrl = '';
    if (pcTouchControl && window.AirCastDesktop?.getControlUrl) {
      try {
        await window.AirCastDesktop.setTouchEnabled?.(true);
        ctrlUrl = await window.AirCastDesktop.getControlUrl(cleanBase);
      } catch {
        ctrlUrl = '';
      }
    } else if (!pcTouchControl) {
      window.AirCastDesktop?.setTouchEnabled?.(false).catch(() => {});
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: captureWidth },
          height: { ideal: captureHeight },
          frameRate: { ideal: targetFps, max: targetFps },
        },
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });

      stopDirectPcCast(false);
      sendStreamRef.current = stream;
      directCastTargetRef.current = { base: cleanBase, pin };
      directCastActiveRef.current = true;
      setTargetPhoneIp(cleanBase);
      try {
        localStorage.setItem('aircast_last_addr', cleanBase);
      } catch {
        // ignore storage error
      }
      setTargetName(label);
      setCastState('casting');
      setShowUsbPanel(false);
      setShowReceivePanel(false);
      showToast(t.castPcStarted(label), 'success');

      const vTrack = stream.getVideoTracks()[0];
      if (vTrack) vTrack.onended = () => stopCasting();

      const video = document.createElement('video');
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      directCastVideoRef.current = video;
      await video.play();

      // Smooth non-dropping FIFO audio sender (eliminates choppy audio cutouts!)
      const audioTracks = stream.getAudioTracks();
      if (audioTracks.length > 0) {
        try {
          const AudioContextCtor =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext })
              .webkitAudioContext;
          if (AudioContextCtor) {
            const ctx = new AudioContextCtor({ latencyHint: 'interactive' });
            directCastAudioCtxRef.current = ctx;
            const src = ctx.createMediaStreamSource(new MediaStream(audioTracks));
            const outChannels = Math.min(2, audioTracks[0].getSettings?.().channelCount || 2);
            const proc = ctx.createScriptProcessor(2048, outChannels, outChannels);
            directCastProcessorRef.current = proc;
            const sr = ctx.sampleRate || 48000;
            const audioUrl = `${cleanBase}/api/mirror/audio?pin=${encodeURIComponent(
              pin
            )}&sr=${sr}&ch=${outChannels}`;
            directCastAudioQueueRef.current = [];
            let audioSending = false;

            const drainAudioQueue = async () => {
              if (audioSending) return;
              audioSending = true;
              try {
                while (directCastActiveRef.current && directCastAudioQueueRef.current.length > 0) {
                  const chunk = directCastAudioQueueRef.current.shift();
                  if (!chunk) continue;
                  try {
                    const r = await fetch(audioUrl, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/octet-stream' },
                      body: chunk,
                    });
                    if (r.status === 410) {
                      stopDirectPcCast(false);
                      setCastState('idle');
                      setTargetName('');
                      sendStreamRef.current?.getTracks().forEach((tr) => tr.stop());
                      sendStreamRef.current = null;
                      return;
                    }
                  } catch {
                    // keep draining smoothly across transient Wi-Fi glitches
                  }
                }
              } finally {
                audioSending = false;
              }
            };

            proc.onaudioprocess = (ev) => {
              if (!directCastActiveRef.current) return;
              const frames = ev.inputBuffer.length;
              const pcm = new Int16Array(frames * outChannels);
              if (outChannels === 2 && ev.inputBuffer.numberOfChannels >= 2) {
                const l = ev.inputBuffer.getChannelData(0);
                const r = ev.inputBuffer.getChannelData(1);
                for (let i = 0; i < frames; i++) {
                  const sl = Math.max(-1, Math.min(1, l[i]));
                  const srS = Math.max(-1, Math.min(1, r[i]));
                  pcm[i * 2] = sl < 0 ? sl * 0x8000 : sl * 0x7fff;
                  pcm[i * 2 + 1] = srS < 0 ? srS * 0x8000 : srS * 0x7fff;
                }
              } else {
                const m = ev.inputBuffer.getChannelData(0);
                for (let i = 0; i < frames; i++) {
                  const s = Math.max(-1, Math.min(1, m[i]));
                  if (outChannels === 2) {
                    const v = s < 0 ? s * 0x8000 : s * 0x7fff;
                    pcm[i * 2] = v;
                    pcm[i * 2 + 1] = v;
                  } else {
                    pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
                  }
                }
              }
              const q = directCastAudioQueueRef.current;
              // Cap queue at ~10 chunks (~450ms) so audio never lags behind video
              if (q.length >= 10) q.shift();
              q.push(pcm.buffer);
              void drainAudioQueue();
            };
            src.connect(proc);
            proc.connect(ctx.destination);
          }
        } catch {
          // keep video streaming if audio capture fails
        }
      }

      // Pipelined video capture: encode next frame while previous JPEG uploads (doubles smoothness!)
      const canvas = document.createElement('canvas');
      const ctx2d = canvas.getContext('2d', { alpha: false });
      if (ctx2d) {
        try {
          ctx2d.imageSmoothingQuality = 'low';
        } catch {
          // ignore on older browsers
        }
      }
      const ctrlParam = ctrlUrl ? `&ctrl=${encodeURIComponent(ctrlUrl)}` : '';
      const frameUrl = `${cleanBase}/api/mirror/frame?pin=${encodeURIComponent(
        pin
      )}&name=${encodeURIComponent(deviceName)}${ctrlParam}`;
      let failures = 0;
      let encoding = false;
      let uploading = false;
      let pendingBlob: Blob | null = null;

      const pumpUpload = async () => {
        if (uploading || !directCastActiveRef.current) return;
        uploading = true;
        try {
          while (directCastActiveRef.current && pendingBlob) {
            const blob = pendingBlob;
            pendingBlob = null;
            try {
              const res = await fetch(frameUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'image/jpeg' },
                body: blob,
              });
              if (res.status === 410) {
                stopCasting();
                return;
              }
              failures = res.ok ? 0 : failures + 1;
            } catch {
              failures++;
            }
            if (failures >= 20) {
              stopCasting();
              return;
            }
          }
        } finally {
          uploading = false;
        }
      };

      const captureLoop = () => {
        if (!directCastActiveRef.current) return;
        const startedAt = performance.now();
        if (!video.videoWidth || !video.videoHeight || !ctx2d || encoding) {
          directCastTimerRef.current = window.setTimeout(captureLoop, 16);
          return;
        }
        const scale = Math.min(1, maxEdge / Math.max(video.videoWidth, video.videoHeight));
        const w = Math.max(2, Math.round(video.videoWidth * scale));
        const h = Math.max(2, Math.round(video.videoHeight * scale));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        ctx2d.drawImage(video, 0, 0, w, h);
        encoding = true;
        canvas.toBlob(
          (blob) => {
            encoding = false;
            if (!directCastActiveRef.current) return;
            if (blob) {
              pendingBlob = blob;
              void pumpUpload();
            }
            const elapsed = performance.now() - startedAt;
            const wait = Math.max(4, Math.round(targetIntervalMs - elapsed));
            directCastTimerRef.current = window.setTimeout(captureLoop, wait);
          },
          'image/jpeg',
          jpegQuality
        );
      };
      captureLoop();
    } catch {
      stopCasting();
    }
  };

  // Load PC monitors when USB/PC settings panel opens inside AirCast-PC.exe
  useEffect(() => {
    if (!showUsbPanel || !window.AirCastDesktop?.getDisplays) return;
    window.AirCastDesktop.getDisplays()
      .then((list) => {
        if (Array.isArray(list)) {
          setPcDisplays(list);
          if (!selectedDisplayId && list[0]?.id) setSelectedDisplayId(list[0].id);
        }
      })
      .catch(() => {});
  }, [showUsbPanel, selectedDisplayId]);

  // SuperDisplay-style Auto-Connect when a USB phone/tablet is plugged in (desktop .exe)
  useEffect(() => {
    if (!isDesktopApp || !autoConnectUsb || castState !== 'idle') return;
    const usbPeer = udpPeers.find((p) => p.usb);
    if (!usbPeer) {
      lastAutoUsbPinRef.current = '';
      return;
    }
    const key = `${usbPeer.pin}:${usbPeer.serverUrl || ''}`;
    if (lastAutoUsbPinRef.current === key) return;
    lastAutoUsbPinRef.current = key;
    handleSelectDevice(usbPeer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDesktopApp, autoConnectUsb, castState, udpPeers]);

  // Send remote touch/mouse event back to Windows PC
  const sendRemoteInput = useCallback(
    (payload: Record<string, unknown>) => {
      if (!remoteControlUrl || !touchMode) return;
      fetch(remoteControlUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(() => {});
    },
    [remoteControlUrl, touchMode]
  );

  // Map touch/pointer client coords accurately onto normalized [0..1] inside displayed PC screen image
  const mapTouchToNormalized = useCallback(
    (clientX: number, clientY: number) => {
      const img = receiveImgRef.current;
      if (!img) return null;
      const rect = img.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const nw = img.naturalWidth || rect.width;
      const nh = img.naturalHeight || rect.height;
      let left = rect.left;
      let top = rect.top;
      let w = rect.width;
      let h = rect.height;

      if (displayMode === 'contain') {
        const imgAspect = nw / nh;
        const boxAspect = rect.width / rect.height;
        if (imgAspect > boxAspect) {
          h = rect.width / imgAspect;
          top = rect.top + (rect.height - h) / 2;
        } else {
          w = rect.height * imgAspect;
          left = rect.left + (rect.width - w) / 2;
        }
      } else if (displayMode === 'cover') {
        const imgAspect = nw / nh;
        const boxAspect = rect.width / rect.height;
        if (imgAspect > boxAspect) {
          w = rect.height * imgAspect;
          left = rect.left - (w - rect.width) / 2;
        } else {
          h = rect.width / imgAspect;
          top = rect.top - (h - rect.height) / 2;
        }
      }

      const nx = Math.max(0, Math.min(1, (clientX - left) / w));
      const ny = Math.max(0, Math.min(1, (clientY - top) / h));
      return { nx, ny };
    },
    [displayMode]
  );

  // One-tap project to any discovered device
  const handleSelectDevice = async (peer: DiscoveredPeer) => {
    setTargetName(peer.name);
    setCastState('connecting');

    const peerBase =
      peer.source === 'udp'
        ? peer.serverUrl || (peer.ip ? `http://${peer.ip}:${peer.port || 3000}` : window.location.origin)
        : window.location.origin.startsWith('https://')
        ? window.location.origin
        : peer.serverUrl || (peer.ip ? `http://${peer.ip}:${peer.port || 3000}` : window.location.origin);

    const isUsbTarget = Boolean(peer.usb) || peerBase.includes('127.0.0.1:3001');

    // Inside Android APK -> real native MediaProjection HD video + internal audio directly to peer's LAN server!
    if (canNativeCast && window.AndroidTVBridge?.startNativeScreenCast) {
      const preset = pcFpsMode === 'saver' ? 'saver' : pcFpsMode === 'fast60' ? 'fast' : 'hd';
      const started = window.AndroidTVBridge.startNativeScreenCast(
        peerBase,
        peer.pin,
        deviceName,
        preset
      );
      if (!started) {
        setCastState('idle');
        setTargetName('');
        showToast(t.unsupportedCast, 'warning');
      } else {
        setShowReceivePanel(false);
      }
      return;
    }

    // Plain LAN HTTP in Chrome/Edge blocks getDisplayMedia -> guide PC user straight to AirCast-PC.exe / 127.0.0.1!
    if (!supportsDisplayMedia) {
      setCastState('idle');
      setTargetName('');
      if (!isAndroidApp) {
        if (peerBase) setTargetPhoneIp(peerBase);
        setShowUsbPanel(true);
        showToast(t.httpBlockedCast, 'warning');
      } else {
        showToast(t.unsupportedCast, 'warning');
      }
      return;
    }

    // Inside Windows AirCast-PC.exe, 127.0.0.1:3000, or HTTPS -> 1-click direct 60fps USB / HD cast!
    await startDirectPcCast(peerBase, peer.pin, peer.name, isUsbTarget);
  };

  const handleCancelOrStop = () => {
    if (castState !== 'idle' || nativeCasting) {
      stopCasting();
      return;
    }
    if (isAndroidApp && window.AndroidTVBridge?.closeApp) {
      window.AndroidTVBridge.closeApp();
      return;
    }
    setShowHelp(false);
  };

  const handleSaveName = () => {
    const saved = saveReceiverName(draftName);
    if (saved) {
      setDeviceName(saved);
      showToast(saved, 'success');
    }
  };

  const handleDownloadApkZip = async () => {
    setDownloadingZip(true);
    try {
      const res = await fetch('/api/download/android-tv-project', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          appName: 'AirCast TV Offline',
          packageId: 'com.aircast.tv.offline',
          orientation: 'fullSensor',
          keepScreenOn: true,
          allowCleartextLan: true,
          defaultReceiverMode: true,
        }),
      });
      if (!res.ok) throw new Error('download failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'AirCast-TV-Offline-APK-Project.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      showToast('Download failed', 'error');
    } finally {
      setDownloadingZip(false);
    }
  };

  const handleDownloadUsbLauncher = async () => {
    setDownloadingUsbZip(true);
    try {
      // Inside Android phone/tablet APK -> save bundled ZIP straight to Downloads folder (works 100% offline!)
      if (window.AndroidTVBridge?.savePcUsbLauncherToDownloads) {
        const ok = window.AndroidTVBridge.savePcUsbLauncherToDownloads();
        showToast(ok ? t.savedDownloads : 'Download failed', ok ? 'success' : 'error');
        return;
      }

      const originParam = encodeURIComponent(window.location.origin);
      const res = await fetch(`/api/download/desktop-usb-launcher?origin=${originParam}`);
      if (!res.ok) throw new Error('download failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'AirCast-PC-USB-Launcher.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('AirCast-PC-USB-Launcher.zip', 'success');
    } catch {
      showToast('Download failed', 'error');
    } finally {
      setDownloadingUsbZip(false);
    }
  };

  const handleInstallDesktopOrBrowser = async () => {
    if (isInstalled) {
      showToast(t.alreadyInstalled, 'success');
      return;
    }
    if (isInstallable) {
      const ok = await install();
      if (ok) showToast(t.alreadyInstalled, 'success');
      return;
    }
    if (isIOS) {
      showToast(t.iosInstallHint, 'info');
      return;
    }
    setShowUsbPanel(true);
    showToast(t.pcGuideToast, 'info');
  };

  const handleOpenMiracast = async () => {
    if (typeof window !== 'undefined' && window.AndroidTVBridge?.openSystemCastSettings) {
      const ok = window.AndroidTVBridge.openSystemCastSettings();
      if (ok) return;
    }
    if (typeof window !== 'undefined' && window.AirCastDesktop?.openWirelessDisplay) {
      const ok = await window.AirCastDesktop.openWirelessDisplay();
      if (ok) return;
    }
    setShowMiracastPanel(true);
  };

  const handleLoadBluetoothDevices = useCallback(async () => {
    try {
      if (window.AirCastDesktop?.getBluetoothDevices) {
        const list = await window.AirCastDesktop.getBluetoothDevices();
        setBtDevices(Array.isArray(list) ? list : []);
        return;
      }
      if (window.AndroidTVBridge?.getBondedBluetoothDevicesJson) {
        const raw = window.AndroidTVBridge.getBondedBluetoothDevicesJson() || '[]';
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setBtDevices(parsed.map((x) => String(x)).filter(Boolean));
        }
      }
    } catch {
      // ignore bluetooth read error
    }
  }, []);

  const handleOpenBluetoothPanel = () => {
    setShowBluetoothPanel(true);
    void handleLoadBluetoothDevices();
  };

  const handleWebBluetoothPair = async () => {
    const nav = navigator as Navigator & {
      bluetooth?: {
        requestDevice: (opts: { acceptAllDevices: boolean }) => Promise<{ name?: string; id?: string }>;
      };
    };
    if (!nav.bluetooth?.requestDevice) {
      showToast(t.bluetoothUnsupported, 'warning');
      return;
    }
    setBtBusy(true);
    try {
      const dev = await nav.bluetooth.requestDevice({ acceptAllDevices: true });
      const label = dev.name || dev.id || 'Bluetooth Device';
      setBtDevices((prev) => (prev.includes(label) ? prev : [label, ...prev]));
      showToast(t.bluetoothConnectedToast(label), 'success');
    } catch {
      // user cancelled or unavailable
    } finally {
      setBtBusy(false);
    }
  };

  const handleCopyText = async (key: string, value: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedKey(key);
      showToast(t.copiedMsg, 'success');
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? '' : prev)), 1800);
    } catch {
      showToast(value, 'info');
    }
  };

  const handleCastPcToPhone = async () => {
    if (!canNativeCast && !supportsDisplayMedia) {
      showToast(t.httpBlockedCast, 'warning');
      return;
    }

    const normalizeBase = (raw: string) => {
      let val = raw.trim();
      if (!val) return '';
      if (!/^https?:\/\//i.test(val)) {
        if (!/:\d+/.test(val)) val = `${val.replace(/\/+$/, '')}:3000`;
        val = `http://${val}`;
      }
      return val.replace(/\/+$/, '');
    };

    const candidates: string[] = [];
    const typed = normalizeBase(targetPhoneIp);
    if (typed) candidates.push(typed);
    if (
      window.location.origin.startsWith('http') &&
      !window.location.hostname.includes('.run.app')
    ) {
      candidates.push(window.location.origin);
    }
    candidates.push('http://127.0.0.1:3001');

    let target: { base: string; pin: string; name: string } | null = null;
    for (const base of Array.from(new Set(candidates))) {
      try {
        const ctrl = new AbortController();
        const timer = window.setTimeout(() => ctrl.abort(), 1400);
        const res = await fetch(`${base}/api/rooms`, { signal: ctrl.signal, cache: 'no-store' });
        window.clearTimeout(timer);
        if (!res.ok) continue;
        const data = (await res.json()) as {
          rooms?: Array<{ pin?: string; name?: string }>;
        };
        const room = data.rooms?.find((r) => r.pin && r.pin !== selfPin) || data.rooms?.[0];
        if (room?.pin) {
          target = { base, pin: room.pin, name: room.name || 'Device' };
          break;
        }
      } catch {
        // try next candidate
      }
    }

    if (!target) {
      showToast(t.targetPhoneMissing, 'warning');
      return;
    }

    try {
      localStorage.setItem('aircast_last_addr', target.base);
    } catch {
      // ignore
    }

    if (canNativeCast && window.AndroidTVBridge?.startNativeScreenCast) {
      const preset = pcFpsMode === 'saver' ? 'saver' : pcFpsMode === 'fast60' ? 'fast' : 'hd';
      const started = window.AndroidTVBridge.startNativeScreenCast(
        target.base,
        target.pin,
        deviceName,
        preset
      );
      if (started) {
        setTargetName(target.name);
        setCastState('connecting');
        setShowReceivePanel(false);
      } else {
        showToast(t.unsupportedCast, 'warning');
      }
      return;
    }

    await startDirectPcCast(
      target.base,
      target.pin,
      target.name,
      target.base.includes('127.0.0.1:3001')
    );
  };

  const handleDetectOrConnectUsb = async () => {
    // 1. Inside Android APK -> jump straight to USB Tethering settings
    if (window.AndroidTVBridge?.openUsbTetheringSettings) {
      window.AndroidTVBridge.openUsbTetheringSettings();
      return;
    }

    // 2. Inside Windows AirCast-PC.exe -> scan USB Tethering gateways + auto-ADB without navigating away!
    if (window.AirCastDesktop?.scanUsb) {
      try {
        const status = await window.AirCastDesktop.scanUsb();
        const peers = Array.isArray(status?.peers) ? status.peers : [];
        if (peers.length > 0) {
          setUdpPeers(
            peers.map((p) => ({
              id: p.id,
              name: p.name,
              deviceType: p.deviceType || 'phone',
              ip: p.ip,
              port: p.port,
              pin: p.pin,
              serverUrl: p.serverUrl,
              source: 'udp' as const,
              usb: Boolean(p.usb),
            }))
          );
          const usbPeer = peers.find((p) => p.usb) || peers[0];
          if (usbPeer) {
            setUsbConnected(true);
            setUsbDeviceName(usbPeer.name.replace(/\s*\(USB\)\s*$/i, ''));
            if (usbPeer.serverUrl) setTargetPhoneIp(usbPeer.serverUrl);
            setShowUsbPanel(false);
            showToast(t.usbDetectedToast(usbPeer.name), 'success');
            return;
          }
        }
        if (status?.gateways && status.gateways.length > 0) {
          const gw = status.gateways.find((ip) => ip.startsWith('192.168.42.')) || status.gateways[0];
          if (gw && !targetPhoneIp) setTargetPhoneIp(`http://${gw}:3000`);
        }
        if (status?.adbDevices && status.adbDevices.length > 0) {
          setUsbConnected(true);
          setUsbDeviceName(`USB (${status.adbDevices[0]})`);
        }
      } catch {
        // fall through to message
      }
      showToast(t.usbDirectNotFound, 'info');
      return;
    }

    // 3. Local PC browser -> try direct ADB-forwarded USB endpoint (http://127.0.0.1:3001)
    try {
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 900);
      const res = await fetch('http://127.0.0.1:3001/api/health', { signal: ctrl.signal });
      window.clearTimeout(timer);
      if (res.ok) {
        setUsbConnected(true);
        setUsbDeviceName('USB Direct (3001)');
        showToast(t.usbDirectReady, 'success');
        window.location.assign('http://127.0.0.1:3001/?usb=1');
        return;
      }
    } catch {
      // No local ADB bridge listening on 3001 yet
    }

    // 4. Try browser WebUSB picker (Chrome/Edge desktop & Android)
    type WebUsbApi = {
      requestDevice: (opts: { filters: Array<Record<string, unknown>> }) => Promise<{
        productName?: string;
        manufacturerName?: string;
      }>;
    };
    const usbApi = (navigator as unknown as { usb?: WebUsbApi }).usb;
    if (usbApi) {
      try {
        const device = await usbApi.requestDevice({ filters: [] });
        const label = device.productName || device.manufacturerName || 'USB Device';
        setUsbConnected(true);
        setUsbDeviceName(label);
        showToast(t.usbDetectedToast(label), 'success');
        return;
      } catch {
        // User canceled picker or no device selected
      }
    }

    showToast(t.usbDirectNotFound, 'info');
  };

  const toggleFullscreen = () => {
    // Inside Android TV / phone APK -> toggle native Android immersive system bars!
    if (window.AndroidTVBridge?.toggleSystemBars) {
      try {
        const nextFs = Boolean(window.AndroidTVBridge.toggleSystemBars());
        setIsFullscreen(nextFs);
        showToast(nextFs ? t.fullscreenOn : t.fullscreenOff, 'info');
        return;
      } catch {
        // fall through to browser API
      }
    }

    const el = stageRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    if (!el) return;
    if (!document.fullscreenElement && !doc.webkitFullscreenElement) {
      if (typeof el.requestFullscreen === 'function') {
        el.requestFullscreen().catch(() => showToast(t.fullscreenUnsupported, 'info'));
      } else if (typeof el.webkitRequestFullscreen === 'function') {
        Promise.resolve(el.webkitRequestFullscreen()).catch(() =>
          showToast(t.fullscreenUnsupported, 'info')
        );
      } else {
        showToast(t.fullscreenUnsupported, 'info');
      }
    } else if (typeof document.exitFullscreen === 'function') {
      document.exitFullscreen().catch(() => {});
    } else if (typeof doc.webkitExitFullscreen === 'function') {
      Promise.resolve(doc.webkitExitFullscreen()).catch(() => {});
    }
  };

  const toggleMute = () => {
    setIsMuted((prev) => {
      const next = !prev;
      showToast(next ? t.mutedMsg : t.unmutedMsg, 'info');
      return next;
    });
  };

  const hideToolbar = () => {
    setShowToolbar(false);
    showToast(t.barHiddenHint, 'info');
    window.requestAnimationFrame(() => {
      restoreBtnRef.current?.focus();
    });
  };

  const revealToolbar = useCallback((focusHide = false) => {
    setShowToolbar(true);
    if (focusHide) {
      window.requestAnimationFrame(() => {
        hideBtnRef.current?.focus();
      });
    }
  }, []);

  const cycleDisplayMode = () => {
    setDisplayMode((prev) => {
      const next = prev === 'contain' ? 'cover' : prev === 'cover' ? 'fill' : 'contain';
      try {
        localStorage.setItem('aircast_display_mode', next);
      } catch {
        // ignore storage error
      }
      const label = next === 'contain' ? t.fitMode : next === 'cover' ? t.coverMode : t.stretchMode;
      showToast(label, 'info');
      return next;
    });
  };

  const adjustZoom = useCallback(
    (delta: number) => {
      setDisplayZoom((prev) => {
        const next = Math.max(0.5, Math.min(2, Math.round((prev + delta) * 10) / 10));
        showToast(`${Math.round(next * 100)}%`, 'info');
        return next;
      });
    },
    [showToast]
  );

  const resetDisplay = useCallback(() => {
    setDisplayZoom(1);
    setDisplayMode('contain');
    try {
      localStorage.setItem('aircast_display_mode', 'contain');
    } catch {
      // ignore
    }
    showToast(`${t.fitMode} • 100%`, 'info');
  }, [showToast, t.fitMode]);

  useEffect(() => {
    const onFsChange = () => {
      if (window.AndroidTVBridge?.isImmersiveFullscreen) return;
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(document.fullscreenElement || doc.webkitFullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const targetTag = (e.target as HTMLElement | null)?.tagName;
      const inInput = targetTag === 'INPUT' || targetTag === 'TEXTAREA' || targetTag === 'SELECT';
      if (e.key === 'Escape') {
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        } else if (showBluetoothPanel) {
          setShowBluetoothPanel(false);
        } else if (showMiracastPanel) {
          setShowMiracastPanel(false);
        } else if (showReceivePanel) {
          setShowReceivePanel(false);
        } else if (showUsbPanel) {
          setShowUsbPanel(false);
        } else if (showHelp) {
          setShowHelp(false);
        } else if (receiveMode !== 'idle') {
          stopReceiving();
        }
      } else if (!inInput && (e.key === 'r' || e.key === 'R')) {
        e.preventDefault();
        setDraftName(deviceName);
        setShowReceivePanel((prev) => !prev);
      } else if (receiveMode !== 'idle' && !inInput) {
        if (e.key === 'h' || e.key === 'H' || e.key === 'ContextMenu') {
          e.preventDefault();
          setShowToolbar((prev) => {
            const next = !prev;
            if (!next) {
              window.requestAnimationFrame(() => restoreBtnRef.current?.focus());
            } else {
              window.requestAnimationFrame(() => hideBtnRef.current?.focus());
            }
            return next;
          });
        } else if (
          !showToolbar &&
          (e.key === 'Enter' ||
            e.key === ' ' ||
            e.key === 'ArrowUp' ||
            e.key === 'ArrowDown')
        ) {
          revealToolbar(true);
        } else if (e.key === '+' || e.key === '=') {
          adjustZoom(0.1);
        } else if (e.key === '-') {
          adjustZoom(-0.1);
        } else if (e.key === '0') {
          resetDisplay();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showHelp, showUsbPanel, showReceivePanel, showMiracastPanel, showBluetoothPanel, deviceName, receiveMode, showToolbar, stopReceiving, revealToolbar, adjustZoom, resetDisplay]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      stopPcmAudio();
      sendStreamRef.current?.getTracks().forEach((tr) => tr.stop());
      sendPcRef.current?.close();
      receivePcRef.current?.close();
    };
  }, [stopPcmAudio]);

  // Attach incoming WebRTC stream once the <video> mounts inside the active receiver stage
  useEffect(() => {
    if (receiveMode !== 'webrtc') return;
    const videoEl = receiveVideoRef.current;
    const stream = receiveStreamRef.current;
    if (videoEl && stream) {
      videoEl.srcObject = stream;
      videoEl.play().catch(() => {});
    }
  }, [receiveMode, receiveStreamVersion]);

  const isReceiving = receiveMode !== 'idle';
  const isCasting = castState === 'casting' || nativeCasting;
  const isConnecting = castState === 'connecting';

  const mediaFitClass =
    displayMode === 'cover'
      ? 'ac-fit-cover'
      : displayMode === 'fill'
      ? 'ac-fit-fill'
      : 'ac-fit-contain';

  const statusText = isCasting
    ? t.projecting(targetName || 'TV')
    : isConnecting
    ? t.connecting(targetName || 'TV')
    : devices.length > 0
    ? t.foundMany(devices.length)
    : t.searching;

  return (
    <div className="ac-page">
      {/* Subtle Top Toast */}
      {toast && (
        <div aria-live="polite" className="ac-toast">
          {toast.text}
        </div>
      )}

      {/* True Full-Viewport Receiver Screen (ONLY mounted while receiving) */}
      {isReceiving && (
        <div
          ref={stageRef}
          onClick={() => {
            if (audioCtxRef.current?.state === 'suspended') {
              audioCtxRef.current.resume().catch(() => {});
            }
            if (!showToolbar) {
              revealToolbar(false);
            }
          }}
          className="ac-stage"
        >
          {receiveMode === 'mjpeg' && mjpegUrl && (
            <img
              ref={receiveImgRef}
              src={mjpegUrl}
              alt={receiveFrom}
              draggable={false}
              className={`ac-media ${mediaFitClass} ${remoteControlUrl && touchMode ? 'ac-media-touch' : ''}`}
              style={{
                transform: `scale(${displayZoom})`,
                WebkitTransform: `scale(${displayZoom})`,
              }}
              onClick={(e) => {
                if (remoteControlUrl && touchMode) e.stopPropagation();
              }}
              onTouchStart={(e) => {
                if (!remoteControlUrl || !touchMode) return;
                e.stopPropagation();
                if (e.touches.length === 2) {
                  touchStateRef.current.twoFinger = true;
                  touchStateRef.current.lastScrollY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
                  return;
                }
                const pt = e.touches[0];
                if (!pt) return;
                const norm = mapTouchToNormalized(pt.clientX, pt.clientY);
                if (!norm) return;
                touchStateRef.current.down = true;
                touchStateRef.current.moved = false;
                touchStateRef.current.twoFinger = false;
                touchStateRef.current.startX = pt.clientX;
                touchStateRef.current.startY = pt.clientY;
                sendRemoteInput({ action: 'down', nx: norm.nx, ny: norm.ny });
              }}
              onTouchMove={(e) => {
                if (!remoteControlUrl || !touchMode) return;
                e.stopPropagation();
                if (e.touches.length === 2) {
                  const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
                  const dy = (midY - touchStateRef.current.lastScrollY) * 6;
                  touchStateRef.current.lastScrollY = midY;
                  if (Math.abs(dy) >= 12) sendRemoteInput({ action: 'scroll', dy });
                  return;
                }
                const pt = e.touches[0];
                if (!pt || !touchStateRef.current.down) return;
                const now = Date.now();
                if (now - touchStateRef.current.lastMoveAt < 28) return;
                touchStateRef.current.lastMoveAt = now;
                if (
                  Math.abs(pt.clientX - touchStateRef.current.startX) > 6 ||
                  Math.abs(pt.clientY - touchStateRef.current.startY) > 6
                ) {
                  touchStateRef.current.moved = true;
                }
                const norm = mapTouchToNormalized(pt.clientX, pt.clientY);
                if (norm) sendRemoteInput({ action: 'move', nx: norm.nx, ny: norm.ny });
              }}
              onTouchEnd={(e) => {
                if (!remoteControlUrl || !touchMode) return;
                e.stopPropagation();
                if (touchStateRef.current.twoFinger) {
                  if (e.touches.length === 0) touchStateRef.current.twoFinger = false;
                  return;
                }
                const pt = e.changedTouches[0];
                if (!pt) return;
                const norm = mapTouchToNormalized(pt.clientX, pt.clientY);
                touchStateRef.current.down = false;
                if (!norm) return;
                const now = Date.now();
                if (!touchStateRef.current.moved && now - touchStateRef.current.lastTapAt < 320) {
                  sendRemoteInput({ action: 'up', nx: norm.nx, ny: norm.ny });
                  sendRemoteInput({ action: 'dblclick', nx: norm.nx, ny: norm.ny });
                  touchStateRef.current.lastTapAt = 0;
                } else {
                  sendRemoteInput({ action: 'up', nx: norm.nx, ny: norm.ny });
                  if (!touchStateRef.current.moved) touchStateRef.current.lastTapAt = now;
                }
              }}
              onContextMenu={(e) => {
                if (!remoteControlUrl || !touchMode) return;
                e.preventDefault();
                e.stopPropagation();
                const norm = mapTouchToNormalized(e.clientX, e.clientY);
                if (norm) sendRemoteInput({ action: 'rightclick', nx: norm.nx, ny: norm.ny });
              }}
            />
          )}

          {receiveMode === 'webrtc' && (
            <video
              ref={receiveVideoRef}
              autoPlay
              playsInline
              muted={isMuted}
              className={`ac-media ${mediaFitClass}`}
              style={{
                transform: `scale(${displayZoom})`,
                WebkitTransform: `scale(${displayZoom})`,
              }}
            />
          )}

          {receiveMode === 'dlna' && dlnaUrl && dlnaMediaKind === 'video' && (
            <video
              ref={dlnaVideoRef}
              src={dlnaUrl}
              autoPlay
              controls
              playsInline
              muted={isMuted}
              className={`ac-media ${mediaFitClass}`}
              style={{
                transform: `scale(${displayZoom})`,
                WebkitTransform: `scale(${displayZoom})`,
              }}
            />
          )}

          {receiveMode === 'dlna' && dlnaUrl && dlnaMediaKind === 'image' && (
            <img
              src={dlnaUrl}
              alt={receiveFrom}
              draggable={false}
              className={`ac-media ${mediaFitClass}`}
              style={{
                transform: `scale(${displayZoom})`,
                WebkitTransform: `scale(${displayZoom})`,
              }}
            />
          )}

          {receiveMode === 'dlna' && dlnaUrl && dlnaMediaKind === 'audio' && (
            <div className="ac-dlna-audio-card" onClick={(e) => e.stopPropagation()}>
              <p className="ac-dlna-audio-title">{receiveFrom}</p>
              <audio
                ref={dlnaAudioRef}
                src={dlnaUrl}
                autoPlay
                controls
                muted={isMuted}
                className="ac-dlna-audio-el"
              />
            </div>
          )}

          {/* Subtle Corner Show-Bar Button when toolbar is hidden */}
          {!showToolbar && (
            <button
              ref={restoreBtnRef}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                revealToolbar(true);
              }}
              aria-label={t.showBar}
              title={t.showBar}
              className="ac-toolbar-restore"
            >
              <Eye className="ac-icon-sm" />
            </button>
          )}

          {/* Compact Floating TV Control Bar (D-Pad friendly & legacy WebView safe) */}
          {showToolbar && (
            <div onClick={(e) => e.stopPropagation()} className="ac-toolbar">
              <span className="ac-tool-label">
                <span className="ac-dot-live" />
                <span className="ac-tool-label-text">{t.receivingFrom(receiveFrom)}</span>
              </span>

              <button
                type="button"
                onClick={() => adjustZoom(-0.1)}
                aria-label={t.zoomOut}
                title={t.zoomOut}
                className="ac-tool-btn"
              >
                <ZoomOut className="ac-icon-sm" />
              </button>
              <button
                type="button"
                onClick={resetDisplay}
                aria-label={t.resetZoom}
                title={t.resetZoom}
                className="ac-tool-pct"
              >
                {Math.round(displayZoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => adjustZoom(0.1)}
                aria-label={t.zoomIn}
                title={t.zoomIn}
                className="ac-tool-btn"
              >
                <ZoomIn className="ac-icon-sm" />
              </button>

              <button
                type="button"
                onClick={cycleDisplayMode}
                aria-label={
                  displayMode === 'contain'
                    ? t.fitMode
                    : displayMode === 'cover'
                    ? t.coverMode
                    : t.stretchMode
                }
                title={
                  displayMode === 'contain'
                    ? t.fitMode
                    : displayMode === 'cover'
                    ? t.coverMode
                    : t.stretchMode
                }
                className="ac-tool-mode"
              >
                <Scaling className="ac-icon-sm ac-icon-sky" />
                <span className="ac-tool-mode-text">
                  {displayMode === 'contain'
                    ? t.fitMode
                    : displayMode === 'cover'
                    ? t.coverMode
                    : t.stretchMode}
                </span>
              </button>

              {remoteControlUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setTouchMode((prev) => {
                      const next = !prev;
                      showToast(next ? t.touchModeOn : t.touchModeOff, 'info');
                      return next;
                    });
                  }}
                  aria-label={touchMode ? t.touchModeOn : t.touchModeOff}
                  title={touchMode ? t.touchModeOn : t.touchModeOff}
                  className={`ac-tool-btn ${touchMode ? 'ac-tool-btn-active' : ''}`}
                >
                  <MousePointer2 className="ac-icon-sm" />
                </button>
              )}

              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? t.unmutedMsg : t.mutedMsg}
                title={isMuted ? t.unmutedMsg : t.mutedMsg}
                className="ac-tool-btn"
              >
                {isMuted ? (
                  <VolumeX className="ac-icon-sm ac-icon-rose" />
                ) : (
                  <Volume2 className="ac-icon-sm" />
                )}
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label={isFullscreen ? t.fullscreenOff : t.fullscreenOn}
                title={isFullscreen ? t.fullscreenOff : t.fullscreenOn}
                className="ac-tool-btn"
              >
                {isFullscreen ? (
                  <Minimize className="ac-icon-sm" />
                ) : (
                  <Maximize className="ac-icon-sm" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setDraftName(deviceName);
                  setShowReceivePanel(true);
                }}
                aria-label={t.receiveModeBtn}
                title={t.receiveModeBtn}
                className="ac-tool-btn"
              >
                <Radio className="ac-icon-sm ac-icon-emerald" />
              </button>

              <button
                ref={hideBtnRef}
                type="button"
                onClick={hideToolbar}
                aria-label={t.hideBar}
                title={t.hideBar}
                className="ac-tool-btn"
              >
                <EyeOff className="ac-icon-sm" />
              </button>

              <button
                type="button"
                onClick={stopReceiving}
                aria-label={t.disconnect}
                title={t.disconnect}
                className="ac-tool-danger"
              >
                <Power className="ac-icon-sm" />
                <span className="ac-tool-mode-text">{t.disconnect}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Main Wireless Projection Sheet (matches the calm, ultra-simple screenshot) */}
      {!isReceiving && (
        <main className="ac-sheet">
          <div className="ac-header">
            <h1 className="ac-title">{t.title}</h1>
            {isCasting ? (
              <span className="ac-dot-live" />
            ) : (
              <Loader2 className="ac-spinner" />
            )}
          </div>

          <div className="ac-status-block">
            <p className="ac-status">{statusText}</p>
            <p className="ac-hint">{t.hint}</p>
          </div>

          {devices.length > 0 && (
            <div className="ac-device-list">
              {devices.map((peer) => {
                const Icon = getDeviceIcon(peer.deviceType);
                const selected = targetName === peer.name && castState !== 'idle';
                return (
                  <button
                    key={peer.id}
                    type="button"
                    onClick={() => handleSelectDevice(peer)}
                    className={`ac-device-btn ${selected ? 'ac-device-btn-active' : ''}`}
                  >
                    <span className="ac-device-left">
                      <Icon className="ac-icon-md ac-icon-sky" />
                      <span className="ac-device-name">{peer.name}</span>
                    </span>
                    <span className="ac-device-kind">
                      {getDeviceKindLabel(
                        peer.deviceType === 'tv' ||
                          peer.deviceType === 'tablet' ||
                          peer.deviceType === 'phone'
                          ? peer.deviceType
                          : 'computer',
                        lang
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="ac-actions">
            <button
              type="button"
              onClick={handleCancelOrStop}
              className="ac-pill-btn"
            >
              {isCasting || isConnecting ? t.stop : t.cancel}
            </button>
            <button
              type="button"
              onClick={() => {
                setDraftName(deviceName);
                setShowHelp(true);
              }}
              className="ac-pill-btn"
            >
              {t.help}
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setDraftName(deviceName);
              setShowReceivePanel(true);
            }}
            className="ac-receive-btn"
          >
            <span className="ac-dot-pulse" />
            <span className="ac-btn-text-gap">{t.receiveModeBtn}</span>
            <span className="ac-receive-btn-name">{deviceName}</span>
          </button>

          <div className="ac-quick-row">
            <button
              type="button"
              onClick={() => void handleOpenMiracast()}
              className="ac-quick-btn ac-quick-btn-miracast"
            >
              <Cast className="ac-icon-sm ac-icon-sky" />
              <span className="ac-tool-mode-text">{t.miracastBtn}</span>
            </button>
            <button
              type="button"
              onClick={handleOpenBluetoothPanel}
              className="ac-quick-btn ac-quick-btn-bt"
            >
              <Bluetooth className="ac-icon-sm" />
              <span className="ac-tool-mode-text">{t.bluetoothBtn}</span>
            </button>
          </div>

          <div className="ac-quick-row">
            <button
              type="button"
              onClick={() => setShowUsbPanel(true)}
              className={`ac-quick-btn ${usbConnected ? 'ac-quick-btn-active' : ''}`}
            >
              <Usb className="ac-icon-sm" />
              <span className="ac-tool-mode-text">
                {usbConnected ? usbDeviceName || 'USB' : t.usbBtn}
              </span>
            </button>
            {isAndroidApp ? (
              <button
                type="button"
                onClick={handleDownloadUsbLauncher}
                disabled={downloadingUsbZip}
                className="ac-quick-btn"
              >
                <Download className="ac-icon-sm ac-icon-sky" />
                <span className="ac-tool-mode-text">
                  {downloadingUsbZip ? '...' : t.pcZipShort}
                </span>
              </button>
            ) : isDesktopApp ? (
              <button
                type="button"
                onClick={() => {
                  setDraftName(deviceName);
                  setShowHelp(true);
                }}
                className="ac-quick-btn"
              >
                <Laptop className="ac-icon-sm ac-icon-sky" />
                <span className="ac-tool-mode-text">Windows EXE</span>
              </button>
            ) : (
              <a
                href={pcExeDownloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ac-quick-btn"
              >
                <Download className="ac-icon-sm ac-icon-sky" />
                <span className="ac-tool-mode-text">{t.exeShort}</span>
              </a>
            )}
          </div>
        </main>
      )}

      {/* Minimal USB Plug-and-Play & Computer App Modal */}
      {showUsbPanel && (
        <div
          className="ac-help-backdrop"
          onClick={() => setShowUsbPanel(false)}
        >
          <div
            className="ac-help-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ac-help-header">
              <h2 className="ac-help-title">{t.usbModalTitle}</h2>
              <button
                type="button"
                onClick={() => setShowUsbPanel(false)}
                aria-label={t.close}
                className="ac-close-btn"
              >
                <X className="ac-icon-sm" />
              </button>
            </div>

            <div className={`ac-usb-status ${usbConnected ? 'ac-usb-status-on' : ''}`}>
              <span className={`ac-usb-dot ${usbConnected ? 'ac-usb-dot-on' : ''}`} />
              <span>
                {usbTethering
                  ? t.usbTetherActive
                  : usbConnected
                  ? t.usbConnected(usbDeviceName || 'USB Device')
                  : t.usbNotConnected}
              </span>
            </div>

            <div className="ac-usb-steps">
              <div className="ac-usb-step-gap">{t.usbStep1}</div>
              <div className="ac-usb-step-gap">{t.usbStep2}</div>
              {(() => {
                const bridgeIp = window.AndroidTVBridge?.getLocalIpAddress?.() || '';
                const bridgePort = window.AndroidTVBridge?.getLocalServerPort?.() || networkInfo?.port || 3000;
                const urls: string[] = [];
                if (networkInfo?.ips && networkInfo.ips.length > 0 && !window.location.hostname.includes('.run.app')) {
                  for (const ip of networkInfo.ips) {
                    const u = `http://${ip}:${bridgePort}`;
                    if (!urls.includes(u)) urls.push(u);
                  }
                }
                if (bridgeIp) {
                  const u = `http://${bridgeIp}:${bridgePort}`;
                  if (!urls.includes(u)) urls.unshift(u);
                }
                if (urls.length === 0 && networkInfo?.primaryOrigin && !networkInfo.primaryOrigin.includes('.run.app')) {
                  urls.push(networkInfo.primaryOrigin);
                }
                if (urls.length === 0) return null;
                return (
                  <div className="tabular-nums">
                    <strong>IP:</strong> {urls.join('  •  ')}
                  </div>
                );
              })()}
            </div>

            {!isAndroidApp && supportsDisplayMedia && (
              <div className="ac-pc-cast-box">
                {isDesktopApp && (
                  <div className="ac-sd-section">
                    <div className="ac-sd-row">
                      <button
                        type="button"
                        onClick={() => {
                          setPcFpsMode('fast60');
                          try { localStorage.setItem('aircast_pc_fps', 'fast60'); } catch {}
                        }}
                        className={`ac-sd-chip ${pcFpsMode === 'fast60' ? 'ac-sd-chip-on' : ''}`}
                      >
                        {t.fpsFast}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPcFpsMode('hd1080');
                          try { localStorage.setItem('aircast_pc_fps', 'hd1080'); } catch {}
                        }}
                        className={`ac-sd-chip ${pcFpsMode === 'hd1080' ? 'ac-sd-chip-on' : ''}`}
                      >
                        {t.fpsHd}
                      </button>
                    </div>
                    <div className="ac-sd-row">
                      <button
                        type="button"
                        onClick={() => {
                          setPcTouchControl((prev) => {
                            const next = !prev;
                            try { localStorage.setItem('aircast_pc_touch', next ? '1' : '0'); } catch {}
                            window.AirCastDesktop?.setTouchEnabled?.(next).catch(() => {});
                            return next;
                          });
                        }}
                        className={`ac-sd-chip ${pcTouchControl ? 'ac-sd-chip-on' : ''}`}
                      >
                        {pcTouchControl ? t.touchCtrlOn : t.touchCtrlOff}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAutoConnectUsb((prev) => {
                            const next = !prev;
                            try { localStorage.setItem('aircast_auto_usb', next ? '1' : '0'); } catch {}
                            return next;
                          });
                        }}
                        className={`ac-sd-chip ${autoConnectUsb ? 'ac-sd-chip-on' : ''}`}
                      >
                        {autoConnectUsb ? t.autoUsbOn : t.autoUsbOff}
                      </button>
                    </div>
                    {pcDisplays.length > 1 && (
                      <div className="ac-sd-row">
                        <div className="ac-full-w">
                          <label htmlFor="pc-display-select" className="ac-field-label">
                            {t.selectMonitor}
                          </label>
                          <select
                            id="pc-display-select"
                            value={selectedDisplayId}
                            onChange={(e) => {
                              const id = e.target.value;
                              setSelectedDisplayId(id);
                              window.AirCastDesktop?.selectDisplay?.(id).catch(() => {});
                            }}
                            className="ac-sd-select"
                          >
                            {pcDisplays.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name} ({d.width}×{d.height})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}
                  </div>
                )}
                <label htmlFor="pc-target-ip" className="ac-field-label">
                  {t.targetPhoneIp}
                </label>
                <input
                  id="pc-target-ip"
                  type="text"
                  value={targetPhoneIp}
                  placeholder="192.168.42.129:3000"
                  onChange={(e) => setTargetPhoneIp(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCastPcToPhone();
                  }}
                  className="ac-input ac-input-full"
                />
                <button
                  type="button"
                  onClick={handleCastPcToPhone}
                  className="ac-save-btn ac-primary-btn-full"
                >
                  <Laptop className="ac-icon-sm" />
                  <span className="ac-btn-text-gap">{t.castPcToPhone}</span>
                </button>
              </div>
            )}

            <div>
              <button
                type="button"
                onClick={handleDetectOrConnectUsb}
                className="ac-sec-btn"
              >
                <Usb className="ac-icon-sm ac-icon-sky" />
                <span className="ac-btn-text-gap">
                  {window.AndroidTVBridge?.openUsbTetheringSettings
                    ? t.usbTetherBtn
                    : t.usbCheckBtn}
                </span>
              </button>

              {isDesktopApp && (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await window.AirCastDesktop?.createDesktopShortcut?.();
                    showToast(res?.ok ? t.shortcutCreated : t.shortcutFailed, res?.ok ? 'success' : 'error');
                  }}
                  className="ac-sec-btn"
                >
                  <MonitorDown className="ac-icon-sm ac-icon-sky" />
                  <span className="ac-btn-text-gap">{t.createShortcut}</span>
                </button>
              )}

              {!isAndroidApp && !isDesktopApp && (
                <a
                  href={pcExeDownloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ac-save-btn ac-primary-btn-full ac-link-btn"
                >
                  <Download className="ac-icon-sm" />
                  <span className="ac-btn-text-gap">{t.downloadExe}</span>
                </a>
              )}

              {!isAndroidApp && !isDesktopApp && !isInstalled && (
                <button
                  type="button"
                  onClick={handleInstallDesktopOrBrowser}
                  className="ac-sec-btn"
                >
                  <MonitorDown className="ac-icon-sm ac-icon-sky" />
                  <span className="ac-btn-text-gap">{t.pcInstallBtn}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleDownloadUsbLauncher}
                disabled={downloadingUsbZip}
                className="ac-sec-btn ac-sec-btn-muted"
              >
                <Download className="ac-icon-sm ac-icon-sky" />
                <span className="ac-btn-text-gap">
                  {downloadingUsbZip ? '...' : t.usbDownloadLauncher}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Receive / Wait-for-Cast Mode Panel */}
      {showReceivePanel && (
        <div
          className="ac-help-backdrop"
          onClick={() => setShowReceivePanel(false)}
        >
          <div
            className="ac-help-card ac-help-card-scroll"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ac-help-header">
              <h2 className="ac-help-title">{t.receiveModeTitle}</h2>
              <button
                type="button"
                onClick={() => setShowReceivePanel(false)}
                aria-label={t.close}
                className="ac-close-btn"
              >
                <X className="ac-icon-sm" />
              </button>
            </div>

            <div className="ac-receive-banner">
              <div className="ac-receive-status">
                <span className="ac-dot-pulse" />
                <span className="ac-receive-status-text">{t.waitingExternal}</span>
              </div>
              <p className="ac-receive-device-name">{deviceName}</p>
              <p className="ac-receive-caption">{t.showToExternal}</p>
            </div>

            <div>
              <label htmlFor="receive-device-name-input" className="ac-field-label">
                {t.thisDevice}
              </label>
              <div className="ac-name-row">
                <input
                  id="receive-device-name-input"
                  type="text"
                  value={draftName}
                  maxLength={40}
                  onChange={(e) => setDraftName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveName();
                  }}
                  className="ac-input"
                />
                <button
                  type="button"
                  onClick={handleSaveName}
                  className="ac-save-btn"
                >
                  <Check className="ac-icon-sm" />
                  <span className="ac-tool-mode-text">{t.save}</span>
                </button>
              </div>
            </div>

            <div>
              <span className="ac-field-label">{t.pairingPin}</span>
              <div className="ac-copy-row">
                <span className="ac-copy-value ac-copy-pin tabular-nums">{selfPin}</span>
                <button
                  type="button"
                  onClick={() => void handleCopyText('pin', selfPin)}
                  className="ac-copy-btn"
                >
                  {copiedKey === 'pin' ? (
                    <Check className="ac-icon-sm ac-icon-emerald" />
                  ) : (
                    <Copy className="ac-icon-sm" />
                  )}
                  <span className="ac-tool-mode-text">
                    {copiedKey === 'pin' ? t.copiedMsg : t.copyBtn}
                  </span>
                </button>
              </div>
            </div>

            {(() => {
              const bridgeIp = window.AndroidTVBridge?.getLocalIpAddress?.() || '';
              const bridgePort =
                window.AndroidTVBridge?.getLocalServerPort?.() || networkInfo?.port || 3000;
              const urls: string[] = [];
              if (
                networkInfo?.ips &&
                networkInfo.ips.length > 0 &&
                !window.location.hostname.includes('.run.app')
              ) {
                for (const ip of networkInfo.ips) {
                  const u = `http://${ip}:${bridgePort}`;
                  if (!urls.includes(u)) urls.push(u);
                }
              }
              if (bridgeIp) {
                const u = `http://${bridgeIp}:${bridgePort}`;
                if (!urls.includes(u)) urls.unshift(u);
              }
              if (
                urls.length === 0 &&
                networkInfo?.primaryOrigin &&
                !networkInfo.primaryOrigin.includes('.run.app')
              ) {
                urls.push(networkInfo.primaryOrigin);
              }
              if (urls.length === 0) return null;
              return (
                <div>
                  <span className="ac-field-label">{t.localAddress}</span>
                  {urls.map((url) => (
                    <div key={url} className="ac-copy-row">
                      <span className="ac-copy-value tabular-nums">{url}</span>
                      <button
                        type="button"
                        onClick={() => void handleCopyText(url, url)}
                        className="ac-copy-btn"
                      >
                        {copiedKey === url ? (
                          <Check className="ac-icon-sm ac-icon-emerald" />
                        ) : (
                          <Copy className="ac-icon-sm" />
                        )}
                        <span className="ac-tool-mode-text">
                          {copiedKey === url ? t.copiedMsg : t.copyBtn}
                        </span>
                      </button>
                    </div>
                  ))}
                </div>
              );
            })()}

            <div className="ac-sd-section">
              <span className="ac-field-label">{t.audioBufferLabel}</span>
              <div className="ac-sd-row">
                <button
                  type="button"
                  onClick={() => {
                    setAudioBufferMode('smooth');
                    try {
                      localStorage.setItem('aircast_audio_buf', 'smooth');
                    } catch {
                      // ignore
                    }
                  }}
                  className={`ac-sd-chip ${audioBufferMode === 'smooth' ? 'ac-sd-chip-on' : ''}`}
                >
                  {t.audioSmooth}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAudioBufferMode('low');
                    try {
                      localStorage.setItem('aircast_audio_buf', 'low');
                    } catch {
                      // ignore
                    }
                  }}
                  className={`ac-sd-chip ${audioBufferMode === 'low' ? 'ac-sd-chip-on' : ''}`}
                >
                  {t.audioLowLatency}
                </button>
              </div>
            </div>

            {(typeof window !== 'undefined' &&
              (window.AndroidTVBridge?.openSystemCastSettings ||
                window.AirCastDesktop?.openWirelessDisplay)) && (
              <button
                type="button"
                onClick={() => {
                  if (window.AndroidTVBridge?.openSystemCastSettings) {
                    window.AndroidTVBridge.openSystemCastSettings();
                  } else if (window.AirCastDesktop?.openWirelessDisplay) {
                    void window.AirCastDesktop.openWirelessDisplay();
                  }
                }}
                className="ac-sec-btn"
              >
                <ExternalLink className="ac-icon-sm ac-icon-emerald" />
                <span className="ac-btn-text-gap">{t.miracastBtn}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setShowReceivePanel(false);
                setShowUsbPanel(true);
              }}
              className="ac-sec-btn"
            >
              <Usb className="ac-icon-sm ac-icon-sky" />
              <span className="ac-btn-text-gap">{t.usbBtn}</span>
            </button>

            <p className="ac-receive-note">
              {(isAndroidApp || isDesktopApp) ? `${t.dlnaReadyLabel}. ` : ''}
              {t.receiveHint}
            </p>
          </div>
        </div>
      )}

      {/* Standalone Miracast Modal */}
      {showMiracastPanel && (
        <div
          className="ac-help-backdrop"
          onClick={() => setShowMiracastPanel(false)}
        >
          <div
            className="ac-help-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ac-help-header">
              <h2 className="ac-help-title">{t.miracastTitle}</h2>
              <button
                type="button"
                onClick={() => setShowMiracastPanel(false)}
                aria-label={t.close}
                className="ac-close-btn"
              >
                <X className="ac-icon-sm" />
              </button>
            </div>

            <div className="ac-usb-steps">
              <div className="ac-usb-step-gap">{t.miracastStep1}</div>
              <div>{t.miracastStep2}</div>
            </div>

            <p className="ac-receive-note">{t.miracastBrowserHint}</p>

            {(window.AndroidTVBridge?.openSystemCastSettings ||
              window.AirCastDesktop?.openWirelessDisplay) && (
              <button
                type="button"
                onClick={() => void handleOpenMiracast()}
                className="ac-sec-btn"
              >
                <Cast className="ac-icon-sm ac-icon-sky" />
                <span className="ac-btn-text-gap">{t.miracastOpenBtn}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Standalone Bluetooth Connection Modal */}
      {showBluetoothPanel && (
        <div
          className="ac-help-backdrop"
          onClick={() => setShowBluetoothPanel(false)}
        >
          <div
            className="ac-help-card ac-help-card-scroll"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ac-help-header">
              <h2 className="ac-help-title">{t.bluetoothTitle}</h2>
              <button
                type="button"
                onClick={() => setShowBluetoothPanel(false)}
                aria-label={t.close}
                className="ac-close-btn"
              >
                <X className="ac-icon-sm" />
              </button>
            </div>

            <span className="ac-field-label">{t.bluetoothPairedLabel}</span>
            {btDevices.length > 0 ? (
              <div className="ac-bt-list">
                {btDevices.map((name) => (
                  <div key={name} className="ac-bt-item">
                    <Bluetooth className="ac-icon-sm ac-icon-sky" />
                    <span className="ac-bt-name">{name}</span>
                    <span className="ac-bt-tag">{t.bluetoothPairedTag}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="ac-usb-steps">{t.bluetoothEmpty}</div>
            )}

            {(window.AndroidTVBridge?.openBluetoothSettings ||
              window.AirCastDesktop?.openBluetooth) && (
              <button
                type="button"
                onClick={() => {
                  if (window.AndroidTVBridge?.openBluetoothSettings) {
                    window.AndroidTVBridge.openBluetoothSettings();
                  } else if (window.AirCastDesktop?.openBluetooth) {
                    void window.AirCastDesktop.openBluetooth();
                  }
                }}
                className="ac-save-btn ac-primary-btn-full"
              >
                <Bluetooth className="ac-icon-sm" />
                <span className="ac-btn-text-gap">{t.bluetoothOpenSettings}</span>
              </button>
            )}

            {window.AndroidTVBridge?.openUsbTetheringSettings && (
              <button
                type="button"
                onClick={() => window.AndroidTVBridge?.openUsbTetheringSettings?.()}
                className="ac-sec-btn"
              >
                <ExternalLink className="ac-icon-sm ac-icon-sky" />
                <span className="ac-btn-text-gap">{t.bluetoothTetherBtn}</span>
              </button>
            )}

            {!isAndroidApp && (
              <button
                type="button"
                disabled={btBusy}
                onClick={() => void handleWebBluetoothPair()}
                className="ac-sec-btn"
              >
                <Bluetooth className="ac-icon-sm ac-icon-sky" />
                <span className="ac-btn-text-gap">
                  {btBusy ? '...' : t.bluetoothScanWeb}
                </span>
              </button>
            )}

            <p className="ac-receive-note">{t.bluetoothNote}</p>
          </div>
        </div>
      )}

      {/* Minimal Help Modal */}
      {showHelp && (
        <div
          className="ac-help-backdrop"
          onClick={() => setShowHelp(false)}
        >
          <div
            className="ac-help-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ac-help-header">
              <h2 className="ac-help-title">{t.helpTitle}</h2>
              <button
                type="button"
                onClick={() => setShowHelp(false)}
                aria-label={t.close}
                className="ac-close-btn"
              >
                <X className="ac-icon-sm" />
              </button>
            </div>

            <p className="ac-help-desc">{t.helpDesc}</p>

            <div>
              <label htmlFor="device-name-input" className="ac-field-label">
                {t.thisDevice}
              </label>
              <div className="ac-name-row">
                <input
                  id="device-name-input"
                  type="text"
                  value={draftName}
                  maxLength={40}
                  onChange={(e) => setDraftName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveName();
                  }}
                  className="ac-input"
                />
                <button
                  type="button"
                  onClick={handleSaveName}
                  className="ac-save-btn"
                >
                  <Check className="ac-icon-sm" />
                  <span className="ac-tool-mode-text">{t.save}</span>
                </button>
              </div>
            </div>

            <div>
              {typeof window !== 'undefined' && window.AndroidTVBridge?.openSystemCastSettings && (
                <button
                  type="button"
                  onClick={() => window.AndroidTVBridge?.openSystemCastSettings?.()}
                  className="ac-sec-btn"
                >
                  <ExternalLink className="ac-icon-sm ac-icon-sky" />
                  <span className="ac-btn-text-gap">{t.systemCast}</span>
                </button>
              )}

              {!isAndroidApp && !isInstalled && isInstallable && (
                <button
                  type="button"
                  onClick={install}
                  className="ac-sec-btn"
                >
                  <Download className="ac-icon-sm ac-icon-sky" />
                  <span className="ac-btn-text-gap">{t.installApp}</span>
                </button>
              )}

              {!isAndroidApp && (
                <button
                  type="button"
                  onClick={handleDownloadApkZip}
                  disabled={downloadingZip}
                  className="ac-sec-btn"
                >
                  <Download className="ac-icon-sm ac-icon-sky" />
                  <span className="ac-btn-text-gap">{downloadingZip ? '...' : t.downloadApk}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setLang((prev) => (prev === 'km' ? 'en' : 'km'))}
                className="ac-sec-btn ac-sec-btn-muted"
              >
                <Globe className="ac-icon-sm" />
                <span className="ac-btn-text-gap">{t.langSwitch}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
