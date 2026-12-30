import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bluetooth,
  Cast,
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Keyboard,
  Laptop,
  LayoutGrid,
  Loader2,
  Maximize,
  Minimize,
  Monitor,
  MonitorDown,
  MousePointer2,
  Power,
  Scaling,
  Send,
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

function getRtcConfig(hasInternet: boolean): RTCConfiguration {
  return {
    iceServers: hasInternet ? [{ urls: 'stun:stun.l.google.com:19302' }] : [],
  };
}

interface ReceiverSession {
  id: string;
  sid?: string;
  mode: 'webrtc' | 'mjpeg' | 'dlna';
  senderName: string;
  mjpegUrl?: string;
  dlnaUrl?: string;
  dlnaMediaKind?: 'video' | 'image' | 'audio';
  audioUrl?: string;
  controlUrl?: string;
  transport?: string;
}

const COPY = {
  km: {
    title: 'បញ្ចាំងអេក្រង់',
    searching: 'កំពុងស្វែងរកឧបករណ៍...',
    foundMany: (n: number) => `រកឃើញ ${n} ឧបករណ៍ — ចុចដើម្បីបញ្ចាំង`,
    connecting: (name: string) => `កំពុងភ្ជាប់ទៅ ${name}...`,
    projecting: (name: string) => `កំពុងបញ្ចាំងទៅ ${name}`,
    hint: 'ឧបករណ៍នេះរួចរាល់សម្រាប់ទទួល និងបញ្ចាំងភ្លាមៗដោយមិនចាំបាច់មានអ៊ីនធឺណិត។',
    netOnline: 'អ៊ីនធឺណិត៖ ជំនួយរលូន',
    netOffline: 'គ្មានអ៊ីនធឺណិត (Local)',
    cancel: 'បោះបង់',
    stop: 'បញ្ឈប់',
    help: 'ជំនួយ',
    disconnect: 'ផ្តាច់',
    helpTitle: 'ជំនួយ & ការកំណត់',
    helpDesc:
      'បើកកម្មវិធីនេះលើឧបករណ៍ទាំងពីរ (Wi-Fi, Hotspot, Bluetooth Tethering ឬ USB)។ ឈ្មោះឧបករណ៍នឹងបង្ហាញដោយស្វ័យប្រវត្តិ — ចុចលើឈ្មោះដើម្បីបញ្ចាំងភ្លាម។',
    thisDevice: 'ឈ្មោះឧបករណ៍នេះ',
    save: 'រក្សាទុក',
    installApp: 'ដំឡើងកម្មវិធីលើអេក្រង់',
    close: 'បិទ',
    langSwitch: 'English',
    unsupportedCast: 'សូមប្រើកម្មវិធីលើទូរសព្ទ ឬភ្ជាប់តាម USB / Wi-Fi ក្នុងតំបន់',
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
    senderVolLabel: 'កម្រិតសំឡេងឧបករណ៍ទី២',
    fullscreenOn: 'ពេញអេក្រង់',
    fullscreenOff: 'បង្ហាញរបាប្រព័ន្ធ',
    fullscreenUnsupported: 'ឧបករណ៍នេះកំពុងបង្ហាញពេញអេក្រង់រួចហើយ',
    usbBtn: 'USB ADB',
    usbModalTitle: 'USB-A ↔ USB-C (ADB Offline)',
    usbConnected: (name: string) => `USB ADB: ${name}`,
    usbTetherActive: 'USB ADB កំពុងដំណើរការ',
    usbNotConnected: 'មិនទាន់រកឃើញខ្សែ USB ADB ទេ',
    usbCheckBtn: 'ស្វែងរក USB ADB',
    usbTetherBtn: 'ពិនិត្យតំណ USB ADB',
    usbStep1: 'ដោតខ្សែ USB-A ទៅ USB-C (បើក USB Debugging ម្តងលើ Tablet) ដើម្បីបញ្ចាំងភ្លាមទាំង២ទិសដោយមិនប្រើអ៊ីនធឺណិត។',
    usbStep2: 'ចុចប៊ូតុង ⇄ លើរបាខាងលើដើម្បីប្តូរទិស (PC ⇄ Tablet) បានគ្រប់ពេល។',
    usbDirectReady: 'USB ADB រួចរាល់...',
    usbDirectNotFound: 'សូមដោតខ្សែ USB-A ទៅ USB-C និងបើក USB Debugging លើ Tablet។',
    usbStatusAdbMissing: 'រកមិនឃើញ ADB ក្នុងកម្មវិធី — សូមដំឡើង AirCast PC កំណែថ្មី',
    usbStatusStarting: 'កំពុងចាប់ផ្តើម ADB...',
    usbStatusUnauthorized: 'រកឃើញ Tablet — សូមចុច "Allow" លើអេក្រង់ Tablet',
    usbStatusOffline: 'តំណ USB គាំង — សូមដកដោតខ្សែឡើងវិញ ឬបិទ/បើក USB Debugging',
    usbStatusDebuggingOff: 'រកឃើញខ្សែ USB — សូមបើក USB Debugging លើ Tablet',
    usbStatusAppStarting: 'រកឃើញ Tablet — កំពុងបើកកម្មវិធីលើ Tablet...',
    usbDetectedToast: (name: string) => `USB: ${name}`,
    usbRemovedToast: 'បានដកខ្សែ USB',
    usbSwapDir: 'ប្តូរទិស PC ⇄ Tablet',
    iosInstallHint: 'លើ iPhone/iPad៖ ចុច Share → Add to Home Screen',
    alreadyInstalled: 'បានដំឡើងជាកម្មវិធីរួចរាល់',
    castPcToPhone: 'បញ្ចាំងអេក្រង់កុំព្យូទ័រ → ទូរសព្ទ',
    targetPhoneIp: 'IP ទូរសព្ទ / Tablet (USB ឬ Wi-Fi)',
    targetPhoneMissing: 'សូមវាយ IP ទូរសព្ទ (ឧ. 192.168.42.129:3000) ហើយបើកកម្មវិធីលើទូរសព្ទ',
    castPcStarted: (name: string) => `កំពុងបញ្ចាំងអេក្រង់ PC ទៅ ${name}`,
    httpBlockedCast:
      'Browser លើ HTTP ធម្មតាមិនអនុញ្ញាតចាប់អេក្រង់ទេ — សូមបើកតាម 127.0.0.1:3000 ឬកម្មវិធីកុំព្យូទ័រ',
    createShortcut: 'បង្កើត Shortcut លើ Desktop',
    shortcutCreated: 'បានបង្កើត Shortcut "AirCast PC" លើ Desktop រួចរាល់',
    shortcutFailed: 'មិនអាចបង្កើត Shortcut លើ Desktop បានទេ',
    fpsAuto: 'Auto (ច្បាស់+លឿន)',
    fpsUltra: 'Native Ultra (ដើម)',
    fpsFast: '60 FPS (USB លឿន)',
    fpsHd: 'HD 1080p (ច្បាស់)',
    touchCtrlOn: 'Touch/Mouse: បើក',
    touchCtrlOff: 'Touch/Mouse: បិទ',
    autoUsbOn: 'ដោតភ្លាមភ្ជាប់ភ្លាម: បើក',
    autoUsbOff: 'ដោតភ្លាមភ្ជាប់ភ្លាម: បិទ',
    selectMonitor: 'អេក្រង់កុំព្យូទ័រ (Monitor)',
    touchModeOn: 'បើកបញ្ជា Touch/Mouse លើកុំព្យូទ័រ',
    touchModeOff: 'បិទបញ្ជា Touch/Mouse',
    audioBufferLabel: 'សំឡេង & ភាពរលូន',
    audioSmooth: 'រលូន (គ្មានអាក់)',
    audioLowLatency: 'USB លឿន (Low Latency)',
    bluetoothBtn: 'Bluetooth',
    bluetoothTitle: 'ភ្ជាប់ Bluetooth (Offline)',
    bluetoothOpenSettings: 'បើកការកំណត់ Bluetooth',
    bluetoothTetherBtn: 'បើក Bluetooth Tethering',
    bluetoothScanWeb: 'ស្វែងរកឧបករណ៍ Bluetooth',
    bluetoothPairedLabel: 'ឧបករណ៍ Bluetooth ដែលបានភ្ជាប់',
    bluetoothEmpty: 'មិនទាន់រកឃើញឧបករណ៍ Bluetooth ដែលបានផ្គូផ្គងទេ',
    bluetoothPairedTag: 'បានផ្គូផ្គង',
    bluetoothConnectedToast: (name: string) => `បានជ្រើស Bluetooth: ${name}`,
    bluetoothNote:
      'Bluetooth ដំណើរការសម្រាប់ភ្ជាប់សំឡេង និង Bluetooth Tethering (ចែករំលែក IP ក្នុងតំបន់គ្មានអ៊ីនធឺណិត)។ សម្រាប់វីដេអូ HD រលូន សូមប្រើ USB / Wi-Fi / Hotspot។',
    bluetoothUnsupported: 'Browser នេះមិនគាំទ្រ Web Bluetooth ទេ — សូមបើកការកំណត់ Bluetooth របស់ឧបករណ៍។',
    incomingTitle: 'មានឧបករណ៍ថ្មីចង់បញ្ចាំង',
    incomingDesc: (name: string) => `${name} កំពុងស្នើបញ្ចាំងមកឧបករណ៍នេះ។ តើអ្នកចង់ធ្វើដូចម្តេច?`,
    incomingSwitch: 'ប្តូរទៅឧបករណ៍នេះ',
    incomingSplit: 'បង្ហាញទាំងអស់ (ចែកអេក្រង់)',
    incomingDismiss: 'រក្សាឧបករណ៍បច្ចុប្បន្ន',
    splitCount: (n: number) => `${n} អេក្រង់`,
    netHelpNote: 'ប្រើអ៊ីនធឺណិតឧបករណ៍ទី២ជំនួយពេលមានអ៊ីនធឺណិត និងប្តូរទៅ Local ដោយស្វ័យប្រវត្តិពេលគ្មានអ៊ីនធឺណិត។',
    miracastTitle: 'Wireless Display (Miracast) ដើមរបស់ប្រព័ន្ធ',
    miracastOpenBtn: 'បើក Wireless Display (Miracast)',
    miracastWinHint: 'លើកុំព្យូទ័រ Windows សូមចុច Win + K ឬបើក "Wireless Display" ក្នុង Optional Features។',
    miracastTvTip: 'Smart TV: បើក Miracast / Screen Share / Wireless Display លើ TV រួចជ្រើសឈ្មោះ TV។',
    miracastPcTip: 'Windows PC: បើក Optional Features → Wireless Display ម្តង រួចចុច Win + K ដើម្បីភ្ជាប់។',
    miracastAndroidTip: 'Android / Tablet: បើកផ្ទាំង Cast ដើម រួចបើក "Enable wireless display" ហើយជ្រើសឧបករណ៍។',
    rescueBtn: 'សង្គ្រោះ PC (Keyboard & Mouse)',
    rescueTitle: 'បញ្ជាកុំព្យូទ័រទាំងមូល (អេក្រង់បែក)',
    rescueTouchDirect: 'ចុចផ្ទាល់',
    rescueTrackpad: 'Trackpad',
    rescuePadHint: 'អូសដើម្បីរំកិល Cursor • ចុចម្តង = Click',
    rescueLeftClick: 'Left',
    rescueDblClick: '2×',
    rescueRightClick: 'Right',
    rescueTypePlaceholder: 'វាយអក្សរ (ខ្មែរ / English) ផ្ញើទៅ PC...',
    rescueSend: 'ផ្ញើ',
    rescueMonitorLabel: 'អេក្រង់',
    rescueOsk: 'ក្តារចុច PC',
    rescueLock: 'Lock',
    rescueRestart: 'Restart',
    rescueShutdown: 'Shutdown',
    rescueConfirmTap: 'ចុចម្តងទៀតដើម្បីបញ្ជាក់',
    rescueSwitchedDisplay: 'បានប្តូរអេក្រង់ PC រួចរាល់',
    rescueHelpTitle: 'របៀបសង្គ្រោះពេលកុំព្យូទ័របែកអេក្រង់',
    rescueHelpDesc: 'ដំឡើង AirCast PC លើកុំព្យូទ័រឱ្យរត់ក្នុង System Tray — ពេលដោត USB ឬភ្ជាប់ Wi-Fi អ្នកអាចមើលអេក្រង់ បើក Trackpad វាយអក្សរ (ខ្មែរ/អង់គ្លេស) ប្តូរ Monitor និងបញ្ជា Windows ទាំងមូលពីទូរសព្ទ/Tablet បានភ្លាមៗ។',
  },
  en: {
    title: 'Screen Projection',
    searching: 'Searching for devices...',
    foundMany: (n: number) => `${n} device${n === 1 ? '' : 's'} found — tap to cast`,
    connecting: (name: string) => `Connecting to ${name}...`,
    projecting: (name: string) => `Projecting to ${name}`,
    hint: 'Ready to receive and project instantly, even without internet.',
    netOnline: 'Online assist active',
    netOffline: 'Offline (Local)',
    cancel: 'Cancel',
    stop: 'Stop',
    help: 'Help',
    disconnect: 'Disconnect',
    helpTitle: 'Help & Settings',
    helpDesc:
      'Open this app on both devices over Wi-Fi, Hotspot, Bluetooth Tethering, or USB. Nearby devices appear automatically — tap a name to cast.',
    thisDevice: 'This device name',
    save: 'Save',
    installApp: 'Install App',
    close: 'Close',
    langSwitch: 'ភាសាខ្មែរ',
    unsupportedCast: 'Use the mobile app or connect over local USB / Wi-Fi.',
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
    senderVolLabel: 'Device 2 volume',
    fullscreenOn: 'Fullscreen on',
    fullscreenOff: 'System bars shown',
    fullscreenUnsupported: 'Fullscreen already active',
    usbBtn: 'USB ADB',
    usbModalTitle: 'USB-A ↔ USB-C (ADB Offline)',
    usbConnected: (name: string) => `USB ADB: ${name}`,
    usbTetherActive: 'USB ADB active',
    usbNotConnected: 'No USB ADB cable detected',
    usbCheckBtn: 'Detect USB ADB',
    usbTetherBtn: 'Check USB ADB Link',
    usbStep1: 'Plug a USB-A to USB-C cable (with USB Debugging enabled once on the tablet) for instant offline mirroring in both directions.',
    usbStep2: 'Flip direction anytime (PC ⇄ Tablet) with the ⇄ button on the top bar.',
    usbDirectReady: 'USB ADB ready...',
    usbDirectNotFound: 'Plug in USB-A to USB-C with USB Debugging enabled.',
    usbStatusAdbMissing: 'ADB missing in app — install latest AirCast PC',
    usbStatusStarting: 'Starting ADB service...',
    usbStatusUnauthorized: 'Tablet found — tap "Allow" on Tablet screen',
    usbStatusOffline: 'USB link stuck — replug cable or toggle USB Debugging',
    usbStatusDebuggingOff: 'USB cable found — enable USB Debugging on Tablet',
    usbStatusAppStarting: 'Tablet found — launching app on Tablet...',
    usbDetectedToast: (name: string) => `USB: ${name}`,
    usbRemovedToast: 'USB disconnected',
    usbSwapDir: 'Swap PC ⇄ Tablet',
    iosInstallHint: 'On iPhone/iPad: tap Share → Add to Home Screen',
    alreadyInstalled: 'App is already installed',
    castPcToPhone: 'Cast Computer Screen → Phone',
    targetPhoneIp: 'Phone / Tablet IP (USB or Wi-Fi)',
    targetPhoneMissing: 'Enter phone IP (e.g. 192.168.42.129:3000) and keep the app open on the phone',
    castPcStarted: (name: string) => `Casting PC screen to ${name}`,
    httpBlockedCast:
      'Browsers block screen capture over plain LAN HTTP — open via 127.0.0.1:3000 or the desktop app.',
    createShortcut: 'Create Desktop Shortcut',
    shortcutCreated: 'Created "AirCast PC" shortcut on Desktop',
    shortcutFailed: 'Could not create Desktop shortcut',
    fpsAuto: 'Auto (Sharp+Fast)',
    fpsUltra: 'Native Ultra (1:1)',
    fpsFast: '60 FPS (Fast USB)',
    fpsHd: 'HD 1080p (Sharp)',
    touchCtrlOn: 'Touch/Mouse: ON',
    touchCtrlOff: 'Touch/Mouse: OFF',
    autoUsbOn: 'Auto USB Connect: ON',
    autoUsbOff: 'Auto USB Connect: OFF',
    selectMonitor: 'PC Monitor',
    touchModeOn: 'PC Touch/Mouse control ON',
    touchModeOff: 'PC Touch/Mouse control OFF',
    audioBufferLabel: 'Audio smoothness',
    audioSmooth: 'Smooth (No stutter)',
    audioLowLatency: 'USB Low-Latency',
    bluetoothBtn: 'Bluetooth',
    bluetoothTitle: 'Bluetooth (Offline)',
    bluetoothOpenSettings: 'Open Bluetooth Settings',
    bluetoothTetherBtn: 'Open Bluetooth Tethering',
    bluetoothScanWeb: 'Scan Bluetooth Device',
    bluetoothPairedLabel: 'Paired Bluetooth devices',
    bluetoothEmpty: 'No paired Bluetooth devices found yet',
    bluetoothPairedTag: 'Paired',
    bluetoothConnectedToast: (name: string) => `Selected Bluetooth: ${name}`,
    bluetoothNote:
      'Bluetooth handles audio pairing and Bluetooth Tethering (offline local IP sharing). For smooth HD screen video, use USB / Wi-Fi / Hotspot.',
    bluetoothUnsupported: 'Web Bluetooth is not supported in this browser — open your device Bluetooth settings.',
    incomingTitle: 'New device wants to cast',
    incomingDesc: (name: string) => `${name} is connecting to this screen. How would you like to display it?`,
    incomingSwitch: 'Switch to this device',
    incomingSplit: 'Show both (Split Screen)',
    incomingDismiss: 'Keep current device',
    splitCount: (n: number) => `${n} screens`,
    netHelpNote: 'Uses internet assist automatically when available and switches to direct local mode when offline.',
    miracastTitle: 'Native Wireless Display (Miracast)',
    miracastOpenBtn: 'Open Wireless Display (Miracast)',
    miracastWinHint: 'On Windows, press Win + K or enable "Wireless Display" in Optional Features.',
    miracastTvTip: 'Smart TV: Enable Miracast / Screen Share / Wireless Display on your TV and select it.',
    miracastPcTip: 'Windows PC: Add Optional Features → Wireless Display once, then press Win + K to connect.',
    miracastAndroidTip: 'Android / Tablet: Open system Cast settings, toggle "Enable wireless display", and pick your device.',
    rescueBtn: 'PC Rescue (Keyboard & Mouse)',
    rescueTitle: 'Full PC Control (Broken Screen)',
    rescueTouchDirect: 'Direct Touch',
    rescueTrackpad: 'Trackpad',
    rescuePadHint: 'Drag to move cursor • Tap to click',
    rescueLeftClick: 'Left',
    rescueDblClick: '2×',
    rescueRightClick: 'Right',
    rescueTypePlaceholder: 'Type text (Khmer / English) to PC...',
    rescueSend: 'Send',
    rescueMonitorLabel: 'Display',
    rescueOsk: 'PC Keyboard',
    rescueLock: 'Lock',
    rescueRestart: 'Restart',
    rescueShutdown: 'Shutdown',
    rescueConfirmTap: 'Tap again to confirm',
    rescueSwitchedDisplay: 'Switched PC display',
    rescueHelpTitle: 'Broken-Screen PC Rescue Mode',
    rescueHelpDesc: 'Keep AirCast PC running in the Windows System Tray — once connected over USB or Wi-Fi, tap the keyboard button on the viewer bar for Trackpad, Unicode typing, Windows shortcuts, display switching, and power controls.',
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
  const [showBluetoothPanel, setShowBluetoothPanel] = useState(false);
  const [btDevices, setBtDevices] = useState<string[]>([]);
  const [btBusy, setBtBusy] = useState(false);
  const [hasInternet, setHasInternet] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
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
  const [usbAdbStatus, setUsbAdbStatus] = useState<string>('disconnected');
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
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [udpPeers, setUdpPeers] = useState<DiscoveredPeer[]>([]);
  const [latestSignal, setLatestSignal] = useState<SignalMessage | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Sending state
  const [castState, setCastState] = useState<'idle' | 'connecting' | 'casting'>('idle');
  const [targetName, setTargetName] = useState('');
  const [nativeCasting, setNativeCasting] = useState(false);
  const [senderVolume, setSenderVolume] = useState<number>(() => {
    try {
      const raw = localStorage.getItem('aircast_sender_vol');
      if (raw === null || raw.trim() === '') return 100;
      const saved = Number(raw);
      return Number.isFinite(saved) && saved >= 0 && saved <= 100 ? saved : 100;
    } catch {
      return 100;
    }
  });
  const [senderMuted, setSenderMuted] = useState<boolean>(false);
  const senderVolumeRef = useRef<number>(senderVolume);
  const senderMutedRef = useRef<boolean>(false);
  const senderSidRef = useRef<string>(Math.random().toString(36).slice(2, 8));
  const volSendTimerRef = useRef<number | null>(null);
  const [targetPhoneIp, setTargetPhoneIp] = useState<string>(() => {
    try {
      return localStorage.getItem('aircast_last_addr') || '';
    } catch {
      return '';
    }
  });
  const [pcFpsMode, setPcFpsMode] = useState<'auto' | 'ultra' | 'fast60' | 'hd1080' | 'saver'>(() => {
    try {
      const saved = localStorage.getItem('aircast_pc_fps');
      if (saved === 'auto' || saved === 'ultra' || saved === 'fast60' || saved === 'hd1080' || saved === 'saver') return saved;
      return 'auto';
    } catch {
      return 'auto';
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
      return localStorage.getItem('aircast_auto_usb') !== '0';
    } catch {
      return true;
    }
  });
  const [pcDisplays, setPcDisplays] = useState<
    Array<{ id: string; name: string; width: number; height: number }>
  >([]);
  const [selectedDisplayId, setSelectedDisplayId] = useState<string>('');
  const lastAutoUsbPinRef = useRef<string>('');
  const usbAdbPcUrlRef = useRef<string>('http://127.0.0.1:3000');
  const isUsbSessionRef = useRef<boolean>(false);
  const [receiveTransport, setReceiveTransport] = useState<string>('');

  // Receiving state (supports single default session or multi-device split-screen!)
  const [sessions, setSessions] = useState<ReceiverSession[]>([]);
  const [pendingSession, setPendingSession] = useState<ReceiverSession | null>(null);
  const [receiveMode, setReceiveMode] = useState<'idle' | 'webrtc' | 'mjpeg' | 'dlna'>('idle');
  const [receiveFrom, setReceiveFrom] = useState('');
  const [mjpegUrl, setMjpegUrl] = useState('');
  const [dlnaUrl, setDlnaUrl] = useState('');
  const [dlnaMediaKind, setDlnaMediaKind] = useState<'video' | 'image' | 'audio'>('video');
  const [audioStreamUrl, setAudioStreamUrl] = useState('');
  const [remoteControlUrl, setRemoteControlUrl] = useState('');
  const [touchMode, setTouchMode] = useState<boolean>(false);
  const [showRescuePanel, setShowRescuePanel] = useState<boolean>(false);
  const [trackpadMode, setTrackpadMode] = useState<boolean>(false);
  const [rescueText, setRescueText] = useState<string>('');
  const [rescueDisplays, setRescueDisplays] = useState<
    Array<{ id: string; name: string; width: number; height: number; selected?: boolean }>
  >([]);
  const [rescueArmedPower, setRescueArmedPower] = useState<'' | 'restart' | 'shutdown'>('');
  const rescuePadRef = useRef<{ down: boolean; moved: boolean; lastX: number; lastY: number; lastMoveAt: number }>({
    down: false,
    moved: false,
    lastX: 0,
    lastY: 0,
    lastMoveAt: 0,
  });
  const rescueArmTimerRef = useRef<number | null>(null);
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
  const [remoteVolume, setRemoteVolume] = useState<number>(1);
  const remoteVolumeRef = useRef<number>(1);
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
  const toolbarHideTimerRef = useRef<number | null>(null);
  const toolbarMoveThrottleRef = useRef<number>(0);

  const { isInstallable, isInstalled, install } = usePWAInstall();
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

  // Track internet availability for adaptive smooth streaming (online assist vs offline local)
  useEffect(() => {
    const onOnline = () => setHasInternet(true);
    const onOffline = () => setHasInternet(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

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

  // Silently listen for USB-ADB plug/unplug, auto-launch, and swap commands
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
    };
    window.addEventListener('aircast:usb-state', onNativeUsb);

    const onUsbAdbAuto = (event: Event) => {
      const custom = event as CustomEvent<{ auto?: boolean; pcUrl?: string }>;
      if (custom.detail?.pcUrl) usbAdbPcUrlRef.current = custom.detail.pcUrl;
      setUsbConnected(true);
      setUsbDeviceName('PC USB');
      setShowUsbPanel(false);
      setShowHelp(false);
      window.AndroidTVBridge?.setKeepScreenOn?.(true);
    };
    window.addEventListener('aircast:usb-adb-auto', onUsbAdbAuto);

    const onUsbCommand = (event: Event) => {
      const custom = event as CustomEvent<{ cmd?: string; pin?: string; pcUrl?: string }>;
      const cmd = custom.detail?.cmd || '';
      const pcUrl = (custom.detail?.pcUrl || usbAdbPcUrlRef.current || 'http://127.0.0.1:3000').replace(/\/+$/, '');
      if (pcUrl) usbAdbPcUrlRef.current = pcUrl;
      if (cmd === 'stop-cast') {
        if (window.AndroidTVBridge?.stopNativeScreenCast) {
          window.AndroidTVBridge.stopNativeScreenCast();
        }
        setNativeCasting(false);
        setCastState('idle');
        setTargetName('');
      } else if (cmd === 'start-cast') {
        const pin = (custom.detail?.pin || '').trim();
        if (window.AndroidTVBridge?.startNativeScreenCast) {
          const preset = pcFpsMode === 'saver' ? 'saver' : pcFpsMode === 'auto' ? 'auto' : pcFpsMode === 'ultra' ? 'ultra' : 'fast';
          window.AndroidTVBridge.setCastVolume?.(senderVolumeRef.current, senderMutedRef.current);
          directCastTargetRef.current = { base: pcUrl, pin };
          const go = (targetPin: string) => {
            if (!targetPin) return;
            window.AndroidTVBridge?.startNativeScreenCast?.(pcUrl, targetPin, deviceName, preset);
            setTargetName('Windows PC');
            setCastState('connecting');
          };
          if (pin) {
            go(pin);
          } else {
            fetch(`${pcUrl}/api/rooms`, { cache: 'no-store' })
              .then((r) => r.json())
              .then((d: { rooms?: Array<{ pin?: string }> }) => {
                const foundPin = d.rooms?.find((x) => x.pin && x.pin !== selfPin)?.pin || d.rooms?.[0]?.pin || '';
                if (foundPin) {
                  directCastTargetRef.current = { base: pcUrl, pin: foundPin };
                  go(foundPin);
                }
              })
              .catch(() => {});
          }
        }
      }
    };
    window.addEventListener('aircast:usb-command', onUsbCommand);

    // Check cold-launch ADB intent state silently
    if (window.AndroidTVBridge?.getPendingUsbAutoJson) {
      try {
        const parsed = JSON.parse(window.AndroidTVBridge.getPendingUsbAutoJson() || '{}') as {
          auto?: boolean;
          pcUrl?: string;
        };
        if (parsed.auto) {
          if (parsed.pcUrl) usbAdbPcUrlRef.current = parsed.pcUrl;
          setUsbConnected(true);
          setUsbDeviceName('PC USB');
          window.AndroidTVBridge?.setKeepScreenOn?.(true);
        }
      } catch {
        // ignore
      }
    }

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
    };
    const onUsbDisconnect = () => {
      setUsbConnected(false);
      setUsbDeviceName('');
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
      window.removeEventListener('aircast:usb-adb-auto', onUsbAdbAuto);
      window.removeEventListener('aircast:usb-command', onUsbCommand);
      if (usbApi) {
        usbApi.removeEventListener('connect', onUsbConnect);
        usbApi.removeEventListener('disconnect', onUsbDisconnect);
      }
    };
  }, [deviceName, pcFpsMode, selfPin]);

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
                transport: p.transport,
                serial: p.serial,
              }))
            );
            const usbFound = list.find((p) => p.usb);
            if (usbFound) {
              setUsbConnected(true);
              setUsbDeviceName(usbFound.name.replace(/\s*\(USB\)\s*$/i, ''));
            } else {
              setUsbConnected(false);
              setUsbDeviceName('');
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

  const applySessionPrimary = useCallback((session: ReceiverSession | null) => {
    if (!session) {
      setReceiveMode('idle');
      setReceiveFrom('');
      setMjpegUrl('');
      setDlnaUrl('');
      setAudioStreamUrl('');
      setRemoteControlUrl('');
      setTouchMode(false);
      setReceiveTransport('');
      isUsbSessionRef.current = false;
      return;
    }
    setReceiveMode(session.mode);
    setReceiveFrom(session.senderName);
    const isUsb =
      session.transport === 'usb-adb' ||
      Boolean(session.controlUrl && session.controlUrl.startsWith('http://127.0.0.1:'));
    isUsbSessionRef.current = isUsb;
    setReceiveTransport(isUsb ? 'usb-adb' : '');
    if (session.mode === 'mjpeg') {
      setMjpegUrl(session.mjpegUrl || '');
      if (session.audioUrl) setAudioStreamUrl(session.audioUrl);
      setRemoteControlUrl(session.controlUrl || '');
      setTouchMode(Boolean(session.controlUrl));
    } else if (session.mode === 'dlna') {
      setDlnaMediaKind(session.dlnaMediaKind || 'video');
      setDlnaUrl(session.dlnaUrl || '');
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
    if (receiveMode === 'mjpeg' || sessions.some((s) => s.mode === 'mjpeg')) {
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
    setSessions([]);
    setPendingSession(null);
    setMjpegUrl('');
    setDlnaUrl('');
    setAudioStreamUrl('');
    setRemoteControlUrl('');
    setTouchMode(false);
    setShowRescuePanel(false);
    setTrackpadMode(false);
    setRescueDisplays([]);
    setRescueArmedPower('');
    setShowToolbar(true);
    setReceiveMode('idle');
    setReceiveFrom('');
  }, [receiveMode, selfPin, sessions, stopPcmAudio]);

  const removeSessionById = useCallback(
    (id: string) => {
      const target = sessions.find((s) => s.id === id);
      if (target?.mode === 'mjpeg') {
        const sidParam = target.sid ? `&sid=${encodeURIComponent(target.sid)}` : '';
        fetch(`/api/mirror/stop?pin=${encodeURIComponent(selfPin)}${sidParam}&by=receiver`, {
          method: 'POST',
        }).catch(() => {});
      }
      if (target?.mode === 'webrtc') {
        if (receivePcRef.current) {
          receivePcRef.current.close();
          receivePcRef.current = null;
        }
        receiveStreamRef.current = null;
      }
      setSessions((prev) => {
        const next = prev.filter((s) => s.id !== id);
        if (next.length === 0) {
          stopPcmAudio();
          applySessionPrimary(null);
          setShowToolbar(true);
        } else {
          applySessionPrimary(next[0]);
        }
        return next;
      });
    },
    [applySessionPrimary, selfPin, sessions, stopPcmAudio]
  );

  const acceptIncomingSwitch = useCallback(() => {
    if (!pendingSession) return;
    const incoming = pendingSession;
    setPendingSession(null);
    if (incoming.mode !== 'webrtc' && receivePcRef.current) {
      receivePcRef.current.close();
      receivePcRef.current = null;
      receiveStreamRef.current = null;
    }
    if (incoming.mode === 'dlna') stopPcmAudio();
    setSessions([incoming]);
    applySessionPrimary(incoming);
    setShowToolbar(true);
    setShowHelp(false);
  }, [applySessionPrimary, pendingSession, stopPcmAudio]);

  const acceptIncomingSplit = useCallback(() => {
    if (!pendingSession) return;
    const incoming = pendingSession;
    setPendingSession(null);
    setSessions((prev) => {
      if (prev.some((s) => s.id === incoming.id)) {
        return prev.map((s) => (s.id === incoming.id ? incoming : s));
      }
      return [...prev, incoming].slice(0, 4);
    });
    if (incoming.mode === 'mjpeg' && incoming.audioUrl) {
      setAudioStreamUrl((prev) => prev || incoming.audioUrl || '');
    }
    setShowToolbar(true);
    setShowHelp(false);
  }, [pendingSession]);

  const dismissIncomingSession = useCallback(() => {
    if (!pendingSession) return;
    if (pendingSession.mode === 'mjpeg' && pendingSession.sid) {
      fetch(
        `/api/mirror/stop?pin=${encodeURIComponent(selfPin)}&sid=${encodeURIComponent(
          pendingSession.sid
        )}&by=receiver`,
        { method: 'POST' }
      ).catch(() => {});
    }
    setPendingSession(null);
  }, [pendingSession, selfPin]);

  const stopDirectPcCast = useCallback((notifyServer = false) => {
    directCastActiveRef.current = false;
    directCastAudioQueueRef.current = [];
    if (directCastTimerRef.current) {
      window.clearTimeout(directCastTimerRef.current);
      directCastTimerRef.current = null;
    }
    if (volSendTimerRef.current) {
      window.clearTimeout(volSendTimerRef.current);
      volSendTimerRef.current = null;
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
        `${target.base}/api/mirror/stop?pin=${encodeURIComponent(
          target.pin
        )}&sid=${encodeURIComponent(senderSidRef.current)}&by=sender`,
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

  const pushRemoteVolume = useCallback(
    (vol: number, muted: boolean) => {
      if (volSendTimerRef.current) window.clearTimeout(volSendTimerRef.current);
      volSendTimerRef.current = window.setTimeout(() => {
        sendSignal({ type: 'mirror:volume', volume: vol, muted });
        const target = directCastTargetRef.current;
        if (target) {
          fetch(
            `${target.base}/api/mirror/volume?pin=${encodeURIComponent(
              target.pin
            )}&volume=${vol}&muted=${muted ? '1' : '0'}`,
            { method: 'POST' }
          ).catch(() => {});
        }
      }, 60);
    },
    [sendSignal]
  );

  const handleSenderVolumeChange = (nextVol: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(nextVol)));
    setSenderVolume(clamped);
    senderVolumeRef.current = clamped;
    try {
      localStorage.setItem('aircast_sender_vol', String(clamped));
    } catch {
      // ignore
    }
    const nextMuted = clamped > 0 && senderMuted ? false : senderMutedRef.current;
    if (clamped > 0 && senderMuted) {
      setSenderMuted(false);
      senderMutedRef.current = false;
    }
    window.AndroidTVBridge?.setCastVolume?.(clamped, nextMuted);
    pushRemoteVolume(clamped, nextMuted);
  };

  const handleSenderMuteToggle = () => {
    setSenderMuted((prev) => {
      const next = !prev;
      senderMutedRef.current = next;
      window.AndroidTVBridge?.setCastVolume?.(senderVolumeRef.current, next);
      pushRemoteVolume(senderVolumeRef.current, next);
      return next;
    });
  };

  const enqueueSession = useCallback(
    (nextSession: ReceiverSession) => {
      setSessions((prev) => {
        if (prev.length === 0) {
          applySessionPrimary(nextSession);
          setShowToolbar(true);
          setShowHelp(false);
          return [nextSession];
        }
        if (prev.some((s) => s.id === nextSession.id)) {
          const updated = prev.map((s) => (s.id === nextSession.id ? { ...s, ...nextSession } : s));
          if (prev[0]?.id === nextSession.id) applySessionPrimary(updated[0]);
          return updated;
        }
        setPendingSession(nextSession);
        return prev;
      });
    },
    [applySessionPrimary]
  );

  // Handle incoming WebSocket signaling for both sending and receiving
  useEffect(() => {
    if (!latestSignal) return;

    // 1. Receiving native Android / PC MJPEG video + PCM16 audio stream
    if (latestSignal.type === 'mirror:started') {
      const senderLabel = latestSignal.senderName || 'Android Phone';
      const sid = latestSignal.senderId || '';
      const streamPath =
        latestSignal.streamUrl ||
        `/api/mirror/stream?pin=${encodeURIComponent(selfPin)}${
          sid ? `&sid=${encodeURIComponent(sid)}` : ''
        }`;
      const sep = streamPath.includes('?') ? '&' : '?';
      const mjpegFull = `${streamPath}${sep}t=${Date.now()}`;
      if (latestSignal.audioUrl) {
        if (latestSignal.sampleRate || latestSignal.channels) {
          const nextMeta = {
            sampleRate: latestSignal.sampleRate || 44100,
            channels: latestSignal.channels === 1 ? 1 : 2,
          };
          audioMetaRef.current = nextMeta;
          setAudioMeta(nextMeta);
        }
      }
      enqueueSession({
        id: sid ? `mjpeg:${sid}` : `mjpeg:${senderLabel}`,
        sid: sid || undefined,
        mode: 'mjpeg',
        senderName: senderLabel,
        mjpegUrl: mjpegFull,
        audioUrl: latestSignal.audioUrl || undefined,
        controlUrl: latestSignal.controlUrl || undefined,
        transport: latestSignal.transport || undefined,
      });
      return;
    }

    // Silent USB-ADB attach/detach state sync
    if (latestSignal.type === 'usb:adb-state') {
      const connected = Boolean(latestSignal.connected);
      setUsbConnected(connected);
      setUsbDeviceName(connected ? latestSignal.deviceName || 'USB Device' : '');
      if (connected && latestSignal.serverUrl) {
        setTargetPhoneIp(latestSignal.serverUrl);
      }
      if (typeof latestSignal.status === 'string' && latestSignal.status) {
        setUsbAdbStatus(latestSignal.status);
      } else {
        setUsbAdbStatus(connected ? 'ready' : 'disconnected');
      }
      if (!connected) {
        lastAutoUsbPinRef.current = '';
        if (directCastTargetRef.current?.base.includes('127.0.0.1:3001')) {
          stopDirectPcCast(false);
          setCastState('idle');
          setTargetName('');
        }
        if (isUsbSessionRef.current) {
          stopPcmAudio();
          setSessions((prev) => {
            const remaining = prev.filter((s) => s.transport !== 'usb-adb');
            if (remaining.length === 0) applySessionPrimary(null);
            else applySessionPrimary(remaining[0]);
            return remaining;
          });
        }
      }
      return;
    }

    // PC receives swap request from tablet -> start PC → Tablet stream silently
    if (latestSignal.type === 'usb:start-pc-cast' && isDesktopApp) {
      const serverUrl = latestSignal.serverUrl || 'http://127.0.0.1:3001';
      const pin = latestSignal.pin || '';
      const label = latestSignal.deviceName || usbDeviceName || 'Tablet';
      stopPcmAudio();
      setSessions([]);
      applySessionPrimary(null);
      setShowToolbar(true);
      void startDirectPcCast(serverUrl, pin, label, true);
      return;
    }

    // Remote phone/tablet switched PC monitor while casting -> restart PC stream seamlessly
    if (latestSignal.type === 'usb:restart-pc-cast' && isDesktopApp && directCastActiveRef.current) {
      const target = directCastTargetRef.current;
      if (target && target.base) {
        if (latestSignal.selectedId) setSelectedDisplayId(latestSignal.selectedId);
        void startDirectPcCast(
          target.base,
          target.pin || '',
          targetName || usbDeviceName || 'Tablet',
          target.base.startsWith('http://127.0.0.1:')
        );
      }
      return;
    }

    // WebSocket fallback for USB command inside Android WebView
    if (latestSignal.type === 'usb:command' && latestSignal.action) {
      window.dispatchEvent(
        new CustomEvent('aircast:usb-command', {
          detail: {
            cmd: latestSignal.action,
            pin: latestSignal.pin || '',
            pcUrl: latestSignal.url || usbAdbPcUrlRef.current,
          },
        })
      );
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

    // Remote volume control from Device 1 (sender) -> Device 2 (receiver)
    if (latestSignal.type === 'mirror:volume') {
      if (typeof latestSignal.volume === 'number') {
        const v = Math.max(0, Math.min(1, latestSignal.volume / 100));
        setRemoteVolume(v);
        remoteVolumeRef.current = v;
        if (gainNodeRef.current) {
          gainNodeRef.current.gain.value =
            (typeof latestSignal.muted === 'boolean' ? latestSignal.muted : isMutedRef.current)
              ? 0
              : v;
        }
        if (receiveVideoRef.current) receiveVideoRef.current.volume = v;
        if (dlnaVideoRef.current) dlnaVideoRef.current.volume = v;
        if (dlnaAudioRef.current) dlnaAudioRef.current.volume = v;
      }
      if (typeof latestSignal.muted === 'boolean') {
        setIsMuted(latestSignal.muted);
      }
      return;
    }

    if (latestSignal.type === 'mirror:stopped') {
      const sid = latestSignal.senderId;
      if (sid) {
        removeSessionById(`mjpeg:${sid}`);
      } else {
        stopPcmAudio();
        setSessions((prev) => {
          const remaining = prev.filter((s) => s.mode !== 'mjpeg');
          if (remaining.length === 0) applySessionPrimary(null);
          else applySessionPrimary(remaining[0]);
          return remaining;
        });
      }
      return;
    }

    if (latestSignal.type === 'dlna:play' && latestSignal.url) {
      try {
        const parsed = new URL(latestSignal.url);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
      } catch {
        return;
      }
      const kind =
        latestSignal.mediaKind === 'image' || latestSignal.mediaKind === 'audio'
          ? latestSignal.mediaKind
          : 'video';
      enqueueSession({
        id: `dlna:${latestSignal.url}`,
        mode: 'dlna',
        senderName: latestSignal.title || latestSignal.senderName || 'DLNA',
        dlnaUrl: latestSignal.url,
        dlnaMediaKind: kind,
      });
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
        setSessions((prev) => {
          const remaining = prev.filter((s) => s.mode !== 'dlna');
          if (remaining.length === 0) applySessionPrimary(null);
          else applySessionPrimary(remaining[0]);
          return remaining;
        });
      }
      return;
    }

    if (latestSignal.type === 'dlna:volume' && typeof latestSignal.volume === 'number') {
      const v = Math.max(0, Math.min(1, latestSignal.volume / 100));
      setRemoteVolume(v);
      remoteVolumeRef.current = v;
      if (dlnaVideoRef.current) dlnaVideoRef.current.volume = v;
      if (dlnaAudioRef.current) dlnaAudioRef.current.volume = v;
      return;
    }

    if (latestSignal.type === 'dlna:mute' && typeof latestSignal.muted === 'boolean') {
      setIsMuted(latestSignal.muted);
      return;
    }

    // 2. Receiving WebRTC Offer (uses online STUN assist when online, pure local when offline)
    if (latestSignal.type === 'signal:offer' && latestSignal.payload) {
      const senderLabel = latestSignal.senderName || 'Device';
      (async () => {
        try {
          if (receivePcRef.current) receivePcRef.current.close();
          const pc = new RTCPeerConnection(getRtcConfig(hasInternet));
          receivePcRef.current = pc;

          pc.ontrack = (event) => {
            if (event.streams[0]) {
              receiveStreamRef.current = event.streams[0];
              setReceiveStreamVersion((v) => v + 1);
              enqueueSession({
                id: `webrtc:${senderLabel}`,
                mode: 'webrtc',
                senderName: senderLabel,
              });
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
                setSessions((prev) => {
                  const remaining = prev.filter((s) => s.mode !== 'webrtc');
                  if (remaining.length === 0) applySessionPrimary(null);
                  else applySessionPrimary(remaining[0]);
                  return remaining;
                });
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
          const pc = new RTCPeerConnection(getRtcConfig(hasInternet));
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
    hasInternet,
    receiveMode,
    castState,
    sendSignal,
    stopCasting,
    stopReceiving,
    stopPcmAudio,
    enqueueSession,
    removeSessionById,
    applySessionPrimary,
    showToast,
    t.stoppedMsg,
  ]);

  // Keep mute & remote volume applied instantaneously via GainNode without tearing down audio stream
  useEffect(() => {
    isMutedRef.current = isMuted;
    remoteVolumeRef.current = remoteVolume;
    const effective = isMuted ? 0 : remoteVolume;
    if (gainNodeRef.current) {
      gainNodeRef.current.gain.value = effective;
    }
    if (receiveVideoRef.current) receiveVideoRef.current.volume = remoteVolume;
    if (dlnaVideoRef.current) dlnaVideoRef.current.volume = remoteVolume;
    if (dlnaAudioRef.current) dlnaAudioRef.current.volume = remoteVolume;
    if (!isMuted && audioCtxRef.current?.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
  }, [isMuted, remoteVolume]);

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
    gainNode.gain.value = isMutedRef.current ? 0 : remoteVolumeRef.current;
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
            const audioBuf = ctx.createBuffer(channels, totalFrames, sampleRate);
            const canZeroCopyInt16 = (combined.byteOffset & 1) === 0;

            if (canZeroCopyInt16) {
              const pcm16 = new Int16Array(
                combined.buffer,
                combined.byteOffset,
                usableBytes >> 1
              );
              if (channels === 1) {
                const ch0 = audioBuf.getChannelData(0);
                for (let i = 0; i < totalFrames; i++) {
                  ch0[i] = pcm16[i] / 32768;
                }
              } else {
                const ch0 = audioBuf.getChannelData(0);
                const ch1 = audioBuf.getChannelData(1);
                for (let i = 0; i < totalFrames; i++) {
                  const base = i << 1;
                  ch0[i] = pcm16[base] / 32768;
                  ch1[i] = pcm16[base + 1] / 32768;
                }
              }
            } else {
              const view = new DataView(combined.buffer, combined.byteOffset, usableBytes);
              for (let ch = 0; ch < channels; ch++) {
                const channelData = audioBuf.getChannelData(ch);
                for (let i = 0; i < totalFrames; i++) {
                  channelData[i] = view.getInt16(i * frameBytes + ch * 2, true) / 32768;
                }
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
            const isUsbAudio = isUsbSessionRef.current;
            const isLow = isUsbAudio || audioBufferModeRef.current === 'low';
            const prebuffer = isUsbAudio ? 0.025 : isLow ? 0.035 : 0.065;
            const maxDrift = isUsbAudio ? 0.12 : isLow ? 0.16 : 0.28;
            const minLead = isUsbAudio ? 0.008 : 0.01;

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
          const room = data.rooms?.find((r) => r.pin && r.pin !== selfPin);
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

    const useAuto = pcFpsMode === 'auto';
    const useUltra = pcFpsMode === 'ultra';
    const useHd = pcFpsMode === 'hd1080';
    const useSaver = pcFpsMode === 'saver';
    const captureWidth = useAuto || useUltra ? 3840 : useHd ? 1920 : useSaver ? 854 : 1280;
    const captureHeight = useAuto || useUltra ? 2160 : useHd ? 1080 : useSaver ? 480 : 720;
    const targetFps = useAuto || useUltra ? (isUsbTarget ? 60 : 30) : useHd ? 30 : useSaver ? 30 : 60;
    let maxEdge = useAuto ? (isUsbTarget ? 3840 : 1920) : useUltra ? 3840 : useHd ? 1920 : useSaver ? 854 : 1280;
    let jpegQuality = useAuto
      ? isUsbTarget ? 0.92 : 0.82
      : useUltra
      ? isUsbTarget ? 0.92 : 0.86
      : useHd
      ? isUsbTarget ? 0.82 : 0.78
      : useSaver
      ? 0.62
      : isUsbTarget ? 0.76 : 0.7;
    let targetIntervalMs = useAuto
      ? isUsbTarget ? 16 : 20
      : useUltra
      ? isUsbTarget ? 18 : 25
      : useHd
      ? isUsbTarget ? 22 : 25
      : useSaver
      ? 28
      : 16;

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
      if (!isUsbTarget) {
        showToast(t.castPcStarted(label), 'success');
      }

      const vTrack = stream.getVideoTracks()[0];
      if (vTrack) vTrack.onended = () => stopCasting();

      const video = document.createElement('video');
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      directCastVideoRef.current = video;
      await video.play();

      const sidParam = `&sid=${encodeURIComponent(senderSidRef.current)}`;

      // Smooth non-dropping FIFO audio sender scaled live by Device 1 volume slider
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
            )}${sidParam}&sr=${sr}&ch=${outChannels}`;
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
              const gain = senderMutedRef.current ? 0 : senderVolumeRef.current / 100;
              const pcm = new Int16Array(frames * outChannels);
              if (outChannels === 2 && ev.inputBuffer.numberOfChannels >= 2) {
                const l = ev.inputBuffer.getChannelData(0);
                const r = ev.inputBuffer.getChannelData(1);
                for (let i = 0; i < frames; i++) {
                  const sl = Math.max(-1, Math.min(1, l[i] * gain));
                  const srS = Math.max(-1, Math.min(1, r[i] * gain));
                  pcm[i * 2] = sl < 0 ? sl * 0x8000 : sl * 0x7fff;
                  pcm[i * 2 + 1] = srS < 0 ? srS * 0x8000 : srS * 0x7fff;
                }
              } else {
                const m = ev.inputBuffer.getChannelData(0);
                for (let i = 0; i < frames; i++) {
                  const s = Math.max(-1, Math.min(1, m[i] * gain));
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
      )}${sidParam}&name=${encodeURIComponent(deviceName)}${ctrlParam}`;
      let failures = 0;
      let encoding = false;
      let uploading = false;
      let pendingBlob: Blob | null = null;
      // 4-tier RTT-adaptive quality controller (Auto mode):
      // Tier 0: Native 1:1 / Q=92 / 16ms -> Tier 1: Native 1:1 / Q=84 / 16ms
      // Tier 2: 1920px / Q=78 / 20ms     -> Tier 3: 1280px / Q=68 / 24ms
      const autoTiers = [
        { maxEdge: 3840, quality: 0.92, interval: 16 },
        { maxEdge: 3840, quality: 0.84, interval: 16 },
        { maxEdge: 1920, quality: 0.78, interval: 20 },
        { maxEdge: 1280, quality: 0.68, interval: 24 },
      ];
      let adaptiveTier = isUsbTarget ? 0 : 2;
      let slowStreak = 0;
      let fastStreak = 0;
      const applyTier = (tierIdx: number) => {
        const tier = autoTiers[Math.max(0, Math.min(autoTiers.length - 1, tierIdx))];
        maxEdge = tier.maxEdge;
        jpegQuality = tier.quality;
        targetIntervalMs = tier.interval;
      };
      if (useAuto) applyTier(adaptiveTier);

      const pumpUpload = async () => {
        if (uploading || !directCastActiveRef.current) return;
        uploading = true;
        try {
          while (directCastActiveRef.current && pendingBlob) {
            const blob = pendingBlob;
            pendingBlob = null;
            const postStartedAt = performance.now();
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
              if (res.ok) {
                failures = 0;
                if (useAuto) {
                  const rttMs = performance.now() - postStartedAt;
                  if (rttMs > 60) {
                    fastStreak = 0;
                    slowStreak++;
                    if (slowStreak >= 3 && adaptiveTier < autoTiers.length - 1) {
                      adaptiveTier++;
                      slowStreak = 0;
                      applyTier(adaptiveTier);
                    }
                  } else if (rttMs < 22) {
                    slowStreak = 0;
                    fastStreak++;
                    if (fastStreak >= 18 && adaptiveTier > 0) {
                      adaptiveTier--;
                      fastStreak = 0;
                      applyTier(adaptiveTier);
                    }
                  } else {
                    slowStreak = 0;
                    fastStreak = 0;
                  }
                }
              } else {
                failures++;
              }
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
        ctx2d.imageSmoothingEnabled = scale < 1;
        if (scale < 1) ctx2d.imageSmoothingQuality = 'high';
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

  // Load PC monitors and live USB ADB status when USB/PC settings panel opens inside AirCast-PC.exe
  useEffect(() => {
    if (!showUsbPanel) return;
    if (window.AirCastDesktop?.getDisplays) {
      window.AirCastDesktop.getDisplays()
        .then((list) => {
          if (Array.isArray(list)) {
            setPcDisplays(list);
            if (!selectedDisplayId && list[0]?.id) setSelectedDisplayId(list[0].id);
          }
        })
        .catch(() => {});
    }
    if (!window.AirCastDesktop?.getUsbAdbState) return;
    let cancelled = false;
    const syncAdbState = () => {
      window.AirCastDesktop?.getUsbAdbState?.()
        .then((st) => {
          if (cancelled || !st) return;
          if (typeof st.status === 'string' && st.status) {
            setUsbAdbStatus(st.status);
          }
          if (st.connected) {
            setUsbConnected(true);
            if (st.deviceName) setUsbDeviceName(st.deviceName);
            if (st.serverUrl) setTargetPhoneIp(st.serverUrl);
          } else {
            setUsbConnected(false);
            if (st.deviceName) setUsbDeviceName(st.deviceName);
          }
        })
        .catch(() => {});
    };
    syncAdbState();
    const timer = window.setInterval(syncAdbState, 1200);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [showUsbPanel, selectedDisplayId]);

  // Silent zero-click instant ADB USB-A ↔ USB-C auto-connect on Windows PC
  useEffect(() => {
    if (!isDesktopApp || !autoConnectUsb || castState !== 'idle' || sessions.length > 0) return;
    const usbPeer = udpPeers.find((p) => p.usb);
    if (!usbPeer) {
      lastAutoUsbPinRef.current = '';
      return;
    }
    const key = `${usbPeer.serial || usbPeer.pin}:${usbPeer.serverUrl || ''}`;
    if (lastAutoUsbPinRef.current === key) return;
    lastAutoUsbPinRef.current = key;
    handleSelectDevice(usbPeer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDesktopApp, autoConnectUsb, castState, sessions.length, udpPeers]);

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

  const rescueBaseUrl = useMemo(() => {
    if (!remoteControlUrl) return '';
    return remoteControlUrl.replace(/\/api\/input\/?$/i, '');
  }, [remoteControlUrl]);

  const sendRescueInput = useCallback(
    (payload: Record<string, unknown>) => {
      if (!remoteControlUrl) return;
      fetch(remoteControlUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(() => {});
    },
    [remoteControlUrl]
  );

  const fetchRescueDisplays = useCallback(() => {
    if (!rescueBaseUrl || !remoteControlUrl.includes('/api/input')) return;
    fetch(`${rescueBaseUrl}/api/rescue/displays`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.displays)) {
          setRescueDisplays(data.displays);
        }
      })
      .catch(() => {});
  }, [rescueBaseUrl, remoteControlUrl]);

  useEffect(() => {
    if (showRescuePanel) {
      fetchRescueDisplays();
    } else {
      setRescueArmedPower('');
    }
  }, [showRescuePanel, fetchRescueDisplays]);

  const sendRescueSystem = useCallback(
    (cmd: string) => {
      if (!rescueBaseUrl) return;
      fetch(`${rescueBaseUrl}/api/rescue/system`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cmd }),
      }).catch(() => {});
    },
    [rescueBaseUrl]
  );

  const handleRescueSelectDisplay = useCallback(
    (id: string) => {
      if (!rescueBaseUrl || !id) return;
      fetch(`${rescueBaseUrl}/api/rescue/select-display`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data && data.ok) {
            setRescueDisplays((prev) => prev.map((d) => ({ ...d, selected: d.id === id })));
            showToast(t.rescueSwitchedDisplay, 'success');
          }
        })
        .catch(() => {});
    },
    [rescueBaseUrl, showToast, t.rescueSwitchedDisplay]
  );

  const handleRescueSendText = useCallback(() => {
    const val = rescueText;
    if (!val) return;
    sendRescueInput({ action: 'type', text: val });
    setRescueText('');
  }, [rescueText, sendRescueInput]);

  const handleRescuePower = useCallback(
    (cmd: 'restart' | 'shutdown') => {
      if (rescueArmedPower !== cmd) {
        setRescueArmedPower(cmd);
        showToast(t.rescueConfirmTap, 'info');
        if (rescueArmTimerRef.current) window.clearTimeout(rescueArmTimerRef.current);
        rescueArmTimerRef.current = window.setTimeout(() => setRescueArmedPower(''), 4000);
        return;
      }
      if (rescueArmTimerRef.current) window.clearTimeout(rescueArmTimerRef.current);
      setRescueArmedPower('');
      sendRescueSystem(cmd);
    },
    [rescueArmedPower, sendRescueSystem, showToast, t.rescueConfirmTap]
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
    if (isUsbTarget && peerBase) {
      setTargetPhoneIp(peerBase);
    }

    // Inside Android APK -> real native MediaProjection HD video + internal audio directly to peer's LAN server!
    if (canNativeCast && window.AndroidTVBridge?.startNativeScreenCast) {
      const preset = pcFpsMode === 'saver' ? 'saver' : pcFpsMode === 'auto' ? 'auto' : pcFpsMode === 'ultra' ? 'ultra' : pcFpsMode === 'fast60' ? 'fast' : 'hd';
      window.AndroidTVBridge.setCastVolume?.(senderVolumeRef.current, senderMutedRef.current);
      directCastTargetRef.current = { base: peerBase, pin: peer.pin };
      const started = window.AndroidTVBridge.startNativeScreenCast(
        peerBase,
        peer.pin,
        deviceName,
        preset
      );
      if (!started) {
        directCastTargetRef.current = null;
        setCastState('idle');
        setTargetName('');
        showToast(t.unsupportedCast, 'warning');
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

  const handleOpenWirelessDisplay = () => {
    if (window.AirCastDesktop?.openWirelessDisplay) {
      window.AirCastDesktop.openWirelessDisplay().catch(() => {
        showToast(t.miracastWinHint, 'info');
      });
      return;
    }
    if (window.AndroidTVBridge?.openSystemCastSettings) {
      const ok = window.AndroidTVBridge.openSystemCastSettings();
      if (!ok) showToast(t.miracastAndroidTip, 'info');
      return;
    }
    showToast(t.miracastWinHint, 'info');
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
    // When running inside AirCast-PC.exe, always try direct offline USB-ADB tunnel FIRST
    // so stale Wi-Fi IPs never block USB mirroring when Wi-Fi is turned off.
    if (isDesktopApp) {
      candidates.push('http://127.0.0.1:3001');
    }
    if (typed && (!isDesktopApp || !typed.includes(`127.0.0.1:${window.location.port || '3000'}`))) {
      candidates.push(typed);
    }
    if (!isDesktopApp) {
      if (
        window.location.origin.startsWith('http') &&
        !window.location.hostname.includes('.run.app')
      ) {
        candidates.push(window.location.origin);
      }
      candidates.push('http://127.0.0.1:3001');
    }

    let target: { base: string; pin: string; name: string } | null = null;
    for (const base of Array.from(new Set(candidates))) {
      try {
        const ctrl = new AbortController();
        const timer = window.setTimeout(() => ctrl.abort(), base.includes('127.0.0.1:3001') ? 1000 : 1200);
        const res = await fetch(`${base}/api/rooms`, { signal: ctrl.signal, cache: 'no-store' });
        window.clearTimeout(timer);
        if (!res.ok) continue;
        const data = (await res.json()) as {
          rooms?: Array<{ pin?: string; name?: string }>;
        };
        const room = data.rooms?.find((r) => r.pin && r.pin !== selfPin);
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
      const preset = pcFpsMode === 'saver' ? 'saver' : pcFpsMode === 'auto' ? 'auto' : pcFpsMode === 'ultra' ? 'ultra' : pcFpsMode === 'fast60' ? 'fast' : 'hd';
      window.AndroidTVBridge.setCastVolume?.(senderVolumeRef.current, senderMutedRef.current);
      directCastTargetRef.current = { base: target.base, pin: target.pin };
      const started = window.AndroidTVBridge.startNativeScreenCast(
        target.base,
        target.pin,
        deviceName,
        preset
      );
      if (started) {
        setTargetName(target.name);
        setCastState('connecting');
      } else {
        directCastTargetRef.current = null;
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

  const handleSwapUsbDirection = useCallback(async () => {
    const currentlyCasting = castState === 'casting' || nativeCasting;
    if (isDesktopApp && window.AirCastDesktop?.swapUsbDirection) {
      const targetDir = currentlyCasting ? 'tablet-to-pc' : 'pc-to-tablet';
      await window.AirCastDesktop.swapUsbDirection(targetDir).catch(() => {});
      return;
    }
    if (isAndroidApp && window.AndroidTVBridge) {
      const pcUrl = (usbAdbPcUrlRef.current || 'http://127.0.0.1:3000').replace(/\/+$/, '');
      if (currentlyCasting) {
        window.AndroidTVBridge.stopNativeScreenCast?.();
        setNativeCasting(false);
        setCastState('idle');
        setTargetName('');
        window.AndroidTVBridge.swapUsbToPc?.(pcUrl);
      } else {
        stopPcmAudio();
        setSessions([]);
        applySessionPrimary(null);
        try {
          const res = await fetch(`${pcUrl}/api/rooms`, { cache: 'no-store' });
          const data = (await res.json()) as { rooms?: Array<{ pin?: string }> };
          const pin = data.rooms?.find((x) => x.pin && x.pin !== selfPin)?.pin || data.rooms?.[0]?.pin || '';
          if (pin && window.AndroidTVBridge.startNativeScreenCast) {
            window.AndroidTVBridge.setCastVolume?.(senderVolumeRef.current, senderMutedRef.current);
            directCastTargetRef.current = { base: pcUrl, pin };
            const preset = pcFpsMode === 'saver' ? 'saver' : pcFpsMode === 'auto' ? 'auto' : pcFpsMode === 'ultra' ? 'ultra' : 'fast';
            const started = window.AndroidTVBridge.startNativeScreenCast(pcUrl, pin, deviceName, preset);
            if (started) {
              setTargetName('Windows PC');
              setCastState('connecting');
            }
          }
        } catch {
          // ignore if ADB reverse not reachable
        }
      }
    }
  }, [applySessionPrimary, castState, deviceName, isAndroidApp, isDesktopApp, nativeCasting, pcFpsMode, selfPin, stopPcmAudio]);

  const getUsbStatusText = (statusCode: string) => {
    switch (statusCode) {
      case 'adb_missing':
        return t.usbStatusAdbMissing;
      case 'starting':
        return t.usbStatusStarting;
      case 'unauthorized':
        return t.usbStatusUnauthorized;
      case 'offline':
        return t.usbStatusOffline;
      case 'debugging_off':
        return t.usbStatusDebuggingOff;
      case 'app_starting':
        return t.usbStatusAppStarting;
      default:
        return t.usbNotConnected;
    }
  };

  const handleDetectOrConnectUsb = async () => {
    // 1. Inside Windows AirCast-PC.exe -> fast ADB-only scan & auto-launch
    if (window.AirCastDesktop?.scanUsb) {
      try {
        const status = await window.AirCastDesktop.scanUsb();
        const code = typeof status?.status === 'string' && status.status ? status.status : 'disconnected';
        setUsbAdbStatus(code);
        const peers = Array.isArray(status?.peers) ? status.peers : [];
        if (peers.length > 0) {
          setUdpPeers(
            peers.map((p) => ({
              id: p.id,
              name: p.name,
              deviceType: p.deviceType || 'tablet',
              ip: p.ip,
              port: p.port,
              pin: p.pin,
              serverUrl: p.serverUrl,
              source: 'udp' as const,
              usb: Boolean(p.usb),
              transport: p.transport,
              serial: p.serial,
            }))
          );
          const usbPeer = peers.find((p) => p.usb) || peers[0];
          if (usbPeer) {
            setUsbConnected(true);
            setUsbAdbStatus('ready');
            setUsbDeviceName(usbPeer.name.replace(/\s*\(USB\)\s*$/i, ''));
            if (usbPeer.serverUrl) setTargetPhoneIp(usbPeer.serverUrl);
            setShowUsbPanel(false);
            handleSelectDevice({
              id: usbPeer.id,
              name: usbPeer.name,
              deviceType: usbPeer.deviceType || 'tablet',
              ip: usbPeer.ip,
              port: usbPeer.port,
              pin: usbPeer.pin,
              serverUrl: usbPeer.serverUrl,
              source: 'udp',
              usb: Boolean(usbPeer.usb),
              transport: usbPeer.transport,
              serial: usbPeer.serial,
            });
            return;
          }
        }
        if (status?.adbDevices && status.adbDevices.length > 0 && code === 'app_starting') {
          setUsbConnected(true);
          setUsbDeviceName(`USB (${status.adbDevices[0]})`);
          window.AirCastDesktop?.launchUsbTablet?.().catch(() => {});
        }
        if (code !== 'disconnected') {
          showToast(getUsbStatusText(code), code === 'starting' || code === 'app_starting' ? 'info' : 'warning');
          return;
        }
      } catch {
        // fall through to message
      }
      showToast(t.usbDirectNotFound, 'info');
      return;
    }

    // 2. Inside Android APK -> check reverse ADB tunnel immediately without leaving app
    if (isAndroidApp) {
      const pcUrl = (usbAdbPcUrlRef.current || 'http://127.0.0.1:3000').replace(/\/+$/, '');
      try {
        const ctrl = new AbortController();
        const timer = window.setTimeout(() => ctrl.abort(), 700);
        const res = await fetch(`${pcUrl}/api/rooms`, { signal: ctrl.signal, cache: 'no-store' });
        window.clearTimeout(timer);
        if (res.ok) {
          setUsbConnected(true);
          setUsbDeviceName('PC USB');
          setShowUsbPanel(false);
          return;
        }
      } catch {
        // not attached yet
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

  const clearToolbarAutoHide = useCallback(() => {
    if (toolbarHideTimerRef.current) {
      window.clearTimeout(toolbarHideTimerRef.current);
      toolbarHideTimerRef.current = null;
    }
  }, []);

  const resetToolbarAutoHide = useCallback(() => {
    clearToolbarAutoHide();
    if (sessions.length === 0 || !showToolbar) return;
    toolbarHideTimerRef.current = window.setTimeout(() => {
      toolbarHideTimerRef.current = null;
      setShowToolbar(false);
    }, 20000);
  }, [clearToolbarAutoHide, sessions.length, showToolbar]);

  const revealToolbar = useCallback((focusHide = false) => {
    setShowToolbar(true);
    if (focusHide) {
      window.requestAnimationFrame(() => {
        hideBtnRef.current?.focus();
      });
    }
  }, []);

  useEffect(() => {
    if (sessions.length > 0 && showToolbar) {
      resetToolbarAutoHide();
    } else {
      clearToolbarAutoHide();
    }
    return () => clearToolbarAutoHide();
  }, [sessions.length, showToolbar, resetToolbarAutoHide, clearToolbarAutoHide]);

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
        } else if (pendingSession) {
          dismissIncomingSession();
        } else if (showBluetoothPanel) {
          setShowBluetoothPanel(false);
        } else if (showUsbPanel) {
          setShowUsbPanel(false);
        } else if (showHelp) {
          setShowHelp(false);
        } else if (showRescuePanel) {
          setShowRescuePanel(false);
        } else if (sessions.length > 0) {
          stopReceiving();
        }
      } else if (sessions.length > 0 && !inInput) {
        if (showToolbar) resetToolbarAutoHide();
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
  }, [showHelp, showRescuePanel, showUsbPanel, showBluetoothPanel, pendingSession, sessions.length, showToolbar, stopReceiving, dismissIncomingSession, revealToolbar, resetToolbarAutoHide, adjustZoom, resetDisplay]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (toolbarHideTimerRef.current) window.clearTimeout(toolbarHideTimerRef.current);
      if (rescueArmTimerRef.current) window.clearTimeout(rescueArmTimerRef.current);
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

  const isReceiving = sessions.length > 0;
  const isCasting = castState === 'casting' || nativeCasting;
  const isConnecting = castState === 'connecting';

  const gridClass =
    sessions.length <= 1
      ? 'ac-stage-grid ac-stage-grid-1'
      : sessions.length === 2
      ? 'ac-stage-grid ac-stage-grid-2'
      : 'ac-stage-grid ac-stage-grid-3';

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

  const activeLabelText =
    sessions.length > 1
      ? t.splitCount(sessions.length)
      : t.receivingFrom(receiveFrom || sessions[0]?.senderName || '');

  return (
    <div className="ac-page">
      {/* Subtle Top Toast */}
      {toast && (
        <div aria-live="polite" className="ac-toast">
          {toast.text}
        </div>
      )}

      {/* True Full-Viewport Receiver Screen (supports single or multi-device split-screen) */}
      {isReceiving && (
        <div
          ref={stageRef}
          onClick={() => {
            if (audioCtxRef.current?.state === 'suspended') {
              audioCtxRef.current.resume().catch(() => {});
            }
            if (!showToolbar) {
              revealToolbar(false);
            } else {
              resetToolbarAutoHide();
            }
          }}
          onTouchStart={() => {
            if (showToolbar) resetToolbarAutoHide();
          }}
          onPointerMove={() => {
            if (!showToolbar) return;
            const now = Date.now();
            if (now - toolbarMoveThrottleRef.current > 1000) {
              toolbarMoveThrottleRef.current = now;
              resetToolbarAutoHide();
            }
          }}
          className="ac-stage"
        >
          <div className={gridClass}>
            {sessions.map((sess, idx) => (
              <div key={sess.id} className="ac-stage-tile">
                {sessions.length > 1 && (
                  <div className="ac-stage-tile-bar" onClick={(e) => e.stopPropagation()}>
                    <span className="ac-stage-tile-label">{sess.senderName}</span>
                    <button
                      type="button"
                      onClick={() => removeSessionById(sess.id)}
                      aria-label={t.disconnect}
                      className="ac-stage-tile-close"
                    >
                      <X className="ac-icon-sm" />
                    </button>
                  </div>
                )}

                {sess.mode === 'mjpeg' && sess.mjpegUrl && (
                  <img
                    ref={idx === 0 ? receiveImgRef : undefined}
                    src={sess.mjpegUrl}
                    alt={sess.senderName}
                    decoding="async"
                    draggable={false}
                    className={`ac-media ${mediaFitClass} ${idx === 0 && sess.controlUrl && touchMode ? 'ac-media-touch' : ''}`}
                    style={{
                      transform: `scale(${displayZoom})`,
                      WebkitTransform: `scale(${displayZoom})`,
                    }}
                    onClick={(e) => {
                      if (idx === 0 && sess.controlUrl && touchMode) e.stopPropagation();
                    }}
                    onTouchStart={(e) => {
                      if (idx !== 0 || !sess.controlUrl || !touchMode) return;
                      e.stopPropagation();
                      if (e.touches.length === 2) {
                        touchStateRef.current.twoFinger = true;
                        touchStateRef.current.lastScrollY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
                        return;
                      }
                      const pt = e.touches[0];
                      if (!pt) return;
                      touchStateRef.current.down = true;
                      touchStateRef.current.moved = false;
                      touchStateRef.current.twoFinger = false;
                      touchStateRef.current.startX = pt.clientX;
                      touchStateRef.current.startY = pt.clientY;
                      if (trackpadMode) return;
                      const norm = mapTouchToNormalized(pt.clientX, pt.clientY);
                      if (!norm) return;
                      sendRemoteInput({ action: 'down', nx: norm.nx, ny: norm.ny });
                    }}
                    onTouchMove={(e) => {
                      if (idx !== 0 || !sess.controlUrl || !touchMode) return;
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
                      if (now - touchStateRef.current.lastMoveAt < 22) return;
                      touchStateRef.current.lastMoveAt = now;
                      if (trackpadMode) {
                        const dx = Math.round((pt.clientX - touchStateRef.current.startX) * 2.1);
                        const dy = Math.round((pt.clientY - touchStateRef.current.startY) * 2.1);
                        if (Math.abs(dx) > 0 || Math.abs(dy) > 0) {
                          touchStateRef.current.moved = true;
                          touchStateRef.current.startX = pt.clientX;
                          touchStateRef.current.startY = pt.clientY;
                          sendRescueInput({ action: 'moverel', dx, dy });
                        }
                        return;
                      }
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
                      if (idx !== 0 || !sess.controlUrl || !touchMode) return;
                      e.stopPropagation();
                      if (touchStateRef.current.twoFinger) {
                        if (e.touches.length === 0) touchStateRef.current.twoFinger = false;
                        return;
                      }
                      if (trackpadMode) {
                        const wasMoved = touchStateRef.current.moved;
                        touchStateRef.current.down = false;
                        if (!wasMoved) {
                          const now = Date.now();
                          if (now - touchStateRef.current.lastTapAt < 320) {
                            sendRescueInput({ action: 'dblclickhere' });
                            touchStateRef.current.lastTapAt = 0;
                          } else {
                            sendRescueInput({ action: 'clickhere' });
                            touchStateRef.current.lastTapAt = now;
                          }
                        }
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
                    onPointerDown={(e) => {
                      if (idx !== 0 || !sess.controlUrl || !touchMode || trackpadMode) return;
                      if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
                      if (e.button !== 0) return;
                      e.stopPropagation();
                      const norm = mapTouchToNormalized(e.clientX, e.clientY);
                      if (!norm) return;
                      touchStateRef.current.down = true;
                      touchStateRef.current.moved = false;
                      touchStateRef.current.twoFinger = false;
                      touchStateRef.current.startX = e.clientX;
                      touchStateRef.current.startY = e.clientY;
                      try {
                        e.currentTarget.setPointerCapture(e.pointerId);
                      } catch {}
                      sendRemoteInput({ action: 'down', nx: norm.nx, ny: norm.ny });
                    }}
                    onPointerMove={(e) => {
                      if (idx !== 0 || !sess.controlUrl || !touchMode || trackpadMode) return;
                      if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
                      if (!touchStateRef.current.down) return;
                      const now = Date.now();
                      if (now - touchStateRef.current.lastMoveAt < 28) return;
                      touchStateRef.current.lastMoveAt = now;
                      if (
                        Math.abs(e.clientX - touchStateRef.current.startX) > 6 ||
                        Math.abs(e.clientY - touchStateRef.current.startY) > 6
                      ) {
                        touchStateRef.current.moved = true;
                      }
                      const norm = mapTouchToNormalized(e.clientX, e.clientY);
                      if (norm) sendRemoteInput({ action: 'move', nx: norm.nx, ny: norm.ny });
                    }}
                    onPointerUp={(e) => {
                      if (idx !== 0 || !sess.controlUrl || !touchMode || trackpadMode) return;
                      if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
                      if (!touchStateRef.current.down) return;
                      e.stopPropagation();
                      const norm = mapTouchToNormalized(e.clientX, e.clientY);
                      touchStateRef.current.down = false;
                      try {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      } catch {}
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
                    onWheel={(e) => {
                      if (idx !== 0 || !sess.controlUrl || !touchMode) return;
                      e.stopPropagation();
                      const norm = mapTouchToNormalized(e.clientX, e.clientY);
                      sendRemoteInput({
                        action: 'scroll',
                        dy: -e.deltaY,
                        nx: norm ? norm.nx : 0.5,
                        ny: norm ? norm.ny : 0.5,
                      });
                    }}
                    onContextMenu={(e) => {
                      if (idx !== 0 || !sess.controlUrl || !touchMode) return;
                      e.preventDefault();
                      e.stopPropagation();
                      const norm = mapTouchToNormalized(e.clientX, e.clientY);
                      if (norm) sendRemoteInput({ action: 'rightclick', nx: norm.nx, ny: norm.ny });
                    }}
                  />
                )}

                {sess.mode === 'webrtc' && (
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

                {sess.mode === 'dlna' && sess.dlnaUrl && sess.dlnaMediaKind === 'video' && (
                  <video
                    ref={dlnaVideoRef}
                    src={sess.dlnaUrl}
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

                {sess.mode === 'dlna' && sess.dlnaUrl && sess.dlnaMediaKind === 'image' && (
                  <img
                    src={sess.dlnaUrl}
                    alt={sess.senderName}
                    decoding="async"
                    draggable={false}
                    className={`ac-media ${mediaFitClass}`}
                    style={{
                      transform: `scale(${displayZoom})`,
                      WebkitTransform: `scale(${displayZoom})`,
                    }}
                  />
                )}

                {sess.mode === 'dlna' && sess.dlnaUrl && sess.dlnaMediaKind === 'audio' && (
                  <div className="ac-dlna-audio-card" onClick={(e) => e.stopPropagation()}>
                    <p className="ac-dlna-audio-title">{sess.senderName}</p>
                    <audio
                      ref={dlnaAudioRef}
                      src={sess.dlnaUrl}
                      autoPlay
                      controls
                      muted={isMuted}
                      className="ac-dlna-audio-el"
                    />
                  </div>
                )}
              </div>
            ))}
          </div>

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
            <div
              onClick={(e) => {
                e.stopPropagation();
                resetToolbarAutoHide();
              }}
              onTouchStart={() => resetToolbarAutoHide()}
              onPointerMove={() => {
                const now = Date.now();
                if (now - toolbarMoveThrottleRef.current > 1000) {
                  toolbarMoveThrottleRef.current = now;
                  resetToolbarAutoHide();
                }
              }}
              className="ac-toolbar"
            >
              <span className="ac-tool-label">
                <span className="ac-dot-live" />
                <span className="ac-tool-label-text">{activeLabelText}</span>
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

              {remoteControlUrl && remoteControlUrl.includes('/api/input') && (
                <button
                  type="button"
                  onClick={() => setShowRescuePanel((prev) => !prev)}
                  aria-label={t.rescueBtn}
                  title={t.rescueBtn}
                  className={`ac-tool-btn ${showRescuePanel ? 'ac-tool-btn-active' : ''}`}
                >
                  <Keyboard className="ac-icon-sm" />
                </button>
              )}

              {(receiveTransport === 'usb-adb' || (usbConnected && isDesktopApp)) && (
                <button
                  type="button"
                  onClick={() => {
                    void handleSwapUsbDirection();
                  }}
                  aria-label={t.usbSwapDir}
                  title={t.usbSwapDir}
                  className="ac-tool-btn"
                >
                  <ArrowLeftRight className="ac-icon-sm ac-icon-sky" />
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

          {/* Broken-Screen PC Rescue Dock: Trackpad + Unicode Keyboard + Windows Shortcuts + Monitors + Power */}
          {showRescuePanel && remoteControlUrl && remoteControlUrl.includes('/api/input') && (
            <div
              className="ac-rescue-dock"
              onClick={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
            >
              <div className="ac-rescue-head">
                <span className="ac-rescue-title-wrap">
                  <Keyboard className="ac-icon-sm ac-icon-sky" />
                  <span className="ac-rescue-title">{t.rescueTitle}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowRescuePanel(false)}
                  aria-label={t.close}
                  className="ac-rescue-close-btn"
                >
                  <X className="ac-icon-sm" />
                </button>
              </div>

              <div className="ac-rescue-mode-row">
                <button
                  type="button"
                  onClick={() => {
                    setTrackpadMode(false);
                    setTouchMode(true);
                  }}
                  className={`ac-rescue-chip ${!trackpadMode ? 'ac-rescue-chip-on' : ''}`}
                >
                  {t.rescueTouchDirect}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTrackpadMode(true);
                    setTouchMode(true);
                  }}
                  className={`ac-rescue-chip ${trackpadMode ? 'ac-rescue-chip-on' : ''}`}
                >
                  {t.rescueTrackpad}
                </button>
                <button
                  type="button"
                  onClick={() => sendRescueInput({ action: 'clickhere' })}
                  className="ac-rescue-chip"
                >
                  {t.rescueLeftClick}
                </button>
                <button
                  type="button"
                  onClick={() => sendRescueInput({ action: 'dblclickhere' })}
                  className="ac-rescue-chip"
                >
                  {t.rescueDblClick}
                </button>
                <button
                  type="button"
                  onClick={() => sendRescueInput({ action: 'rightclickhere' })}
                  className="ac-rescue-chip"
                >
                  {t.rescueRightClick}
                </button>
              </div>

              {trackpadMode && (
                <div
                  className="ac-rescue-pad"
                  onTouchStart={(e) => {
                    const pt = e.touches[0];
                    if (!pt) return;
                    rescuePadRef.current = {
                      down: true,
                      moved: false,
                      lastX: pt.clientX,
                      lastY: pt.clientY,
                      lastMoveAt: 0,
                    };
                  }}
                  onTouchMove={(e) => {
                    const pt = e.touches[0];
                    if (!pt || !rescuePadRef.current.down) return;
                    const now = Date.now();
                    if (now - rescuePadRef.current.lastMoveAt < 18) return;
                    rescuePadRef.current.lastMoveAt = now;
                    const dx = Math.round((pt.clientX - rescuePadRef.current.lastX) * 2.4);
                    const dy = Math.round((pt.clientY - rescuePadRef.current.lastY) * 2.4);
                    if (dx !== 0 || dy !== 0) {
                      rescuePadRef.current.moved = true;
                      rescuePadRef.current.lastX = pt.clientX;
                      rescuePadRef.current.lastY = pt.clientY;
                      sendRescueInput({ action: 'moverel', dx, dy });
                    }
                  }}
                  onTouchEnd={() => {
                    const wasMoved = rescuePadRef.current.moved;
                    rescuePadRef.current.down = false;
                    if (!wasMoved) sendRescueInput({ action: 'clickhere' });
                  }}
                  onPointerDown={(e) => {
                    if (e.pointerType !== 'mouse') return;
                    rescuePadRef.current = {
                      down: true,
                      moved: false,
                      lastX: e.clientX,
                      lastY: e.clientY,
                      lastMoveAt: 0,
                    };
                  }}
                  onPointerMove={(e) => {
                    if (e.pointerType !== 'mouse' || !rescuePadRef.current.down) return;
                    const dx = Math.round((e.clientX - rescuePadRef.current.lastX) * 2);
                    const dy = Math.round((e.clientY - rescuePadRef.current.lastY) * 2);
                    if (dx !== 0 || dy !== 0) {
                      rescuePadRef.current.moved = true;
                      rescuePadRef.current.lastX = e.clientX;
                      rescuePadRef.current.lastY = e.clientY;
                      sendRescueInput({ action: 'moverel', dx, dy });
                    }
                  }}
                  onPointerUp={(e) => {
                    if (e.pointerType !== 'mouse') return;
                    const wasMoved = rescuePadRef.current.moved;
                    rescuePadRef.current.down = false;
                    if (!wasMoved) sendRescueInput({ action: 'clickhere' });
                  }}
                >
                  {t.rescuePadHint}
                </div>
              )}

              <div className="ac-rescue-type-row">
                <input
                  type="text"
                  value={rescueText}
                  onChange={(e) => setRescueText(e.target.value)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') {
                      if (rescueText) {
                        handleRescueSendText();
                      } else {
                        sendRescueInput({ action: 'key', key: 'enter' });
                      }
                    } else if (e.key === 'Backspace' && !rescueText) {
                      sendRescueInput({ action: 'key', key: 'backspace' });
                    }
                  }}
                  placeholder={t.rescueTypePlaceholder}
                  className="ac-rescue-input"
                />
                <button
                  type="button"
                  onClick={handleRescueSendText}
                  className="ac-rescue-send-btn"
                >
                  <Send className="ac-icon-sm" />
                  <span>{t.rescueSend}</span>
                </button>
              </div>

              <div className="ac-rescue-keys-row">
                <button type="button" onClick={() => sendRescueInput({ action: 'key', key: 'esc' })} className="ac-rescue-key">Esc</button>
                <button type="button" onClick={() => sendRescueInput({ action: 'key', key: 'tab' })} className="ac-rescue-key">Tab</button>
                <button type="button" onClick={() => sendRescueInput({ action: 'key', key: 'backspace' })} className="ac-rescue-key">⌫</button>
                <button type="button" onClick={() => sendRescueInput({ action: 'key', key: 'enter' })} className="ac-rescue-key">Enter</button>
                <button type="button" onClick={() => sendRescueInput({ action: 'key', key: 'space' })} className="ac-rescue-key">Space</button>
                <button type="button" onClick={() => sendRescueInput({ action: 'key', key: 'delete' })} className="ac-rescue-key">Del</button>
                <button type="button" onClick={() => sendRescueInput({ action: 'key', key: 'left' })} className="ac-rescue-key">←</button>
                <button type="button" onClick={() => sendRescueInput({ action: 'key', key: 'up' })} className="ac-rescue-key">↑</button>
                <button type="button" onClick={() => sendRescueInput({ action: 'key', key: 'down' })} className="ac-rescue-key">↓</button>
                <button type="button" onClick={() => sendRescueInput({ action: 'key', key: 'right' })} className="ac-rescue-key">→</button>
              </div>

              <div className="ac-rescue-keys-row">
                <button type="button" onClick={() => sendRescueInput({ action: 'hotkey', combo: 'wind' })} className="ac-rescue-key">Win+D</button>
                <button type="button" onClick={() => sendRescueInput({ action: 'hotkey', combo: 'alttab' })} className="ac-rescue-key">Alt+Tab</button>
                <button type="button" onClick={() => sendRescueInput({ action: 'hotkey', combo: 'wine' })} className="ac-rescue-key">Win+E</button>
                <button type="button" onClick={() => sendRescueInput({ action: 'hotkey', combo: 'winp' })} className="ac-rescue-key">Win+P</button>
                <button type="button" onClick={() => sendRescueInput({ action: 'hotkey', combo: 'taskmgr' })} className="ac-rescue-key">Task Mgr</button>
                <button type="button" onClick={() => sendRescueInput({ action: 'hotkey', combo: 'altf4' })} className="ac-rescue-key">Alt+F4</button>
                <button type="button" onClick={() => sendRescueInput({ action: 'hotkey', combo: 'ctrlc' })} className="ac-rescue-key">Ctrl+C</button>
                <button type="button" onClick={() => sendRescueInput({ action: 'hotkey', combo: 'ctrlv' })} className="ac-rescue-key">Ctrl+V</button>
                <button type="button" onClick={() => sendRescueInput({ action: 'hotkey', combo: 'ctrlz' })} className="ac-rescue-key">Ctrl+Z</button>
                <button type="button" onClick={() => sendRescueSystem('osk')} className="ac-rescue-key">{t.rescueOsk}</button>
              </div>

              {rescueDisplays.length > 1 && (
                <div className="ac-rescue-keys-row">
                  {rescueDisplays.map((d, idx) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => handleRescueSelectDisplay(d.id)}
                      className={`ac-rescue-chip ${d.selected ? 'ac-rescue-chip-on' : ''}`}
                    >
                      <Monitor className="ac-icon-sm" />
                      <span>{t.rescueMonitorLabel} {idx + 1}</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="ac-rescue-keys-row">
                <button
                  type="button"
                  onClick={() => sendRescueSystem('lock')}
                  className="ac-rescue-chip"
                >
                  {t.rescueLock}
                </button>
                <button
                  type="button"
                  onClick={() => handleRescuePower('restart')}
                  className={`ac-rescue-chip ${rescueArmedPower === 'restart' ? 'ac-rescue-chip-armed' : 'ac-rescue-chip-warn'}`}
                >
                  {rescueArmedPower === 'restart' ? `${t.rescueRestart}?` : t.rescueRestart}
                </button>
                <button
                  type="button"
                  onClick={() => handleRescuePower('shutdown')}
                  className={`ac-rescue-chip ${rescueArmedPower === 'shutdown' ? 'ac-rescue-chip-armed' : 'ac-rescue-chip-warn'}`}
                >
                  {rescueArmedPower === 'shutdown' ? `${t.rescueShutdown}?` : t.rescueShutdown}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Main Screen Projection Sheet — ultra-clean, calm, zero download clutter */}
      {!isReceiving && (
        <main className="ac-sheet">
          <div className="ac-header">
            <div className="ac-header-left">
              <h1 className="ac-title">{t.title}</h1>
              <div className="ac-self-sub">
                <span className="ac-self-name">{deviceName}</span>
                <span
                  className={`ac-net-pill ${hasInternet ? 'ac-net-pill-on' : 'ac-net-pill-off'}`}
                >
                  <span className="ac-net-dot" />
                  {hasInternet ? t.netOnline : t.netOffline}
                </span>
              </div>
            </div>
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

          {/* Sender volume control routed live to Device 2 */}
          {isCasting && (
            <div className="ac-sender-audio-bar" aria-label={t.senderVolLabel}>
              <button
                type="button"
                onClick={handleSenderMuteToggle}
                aria-label={senderMuted ? t.unmutedMsg : t.mutedMsg}
                title={senderMuted ? t.unmutedMsg : t.mutedMsg}
                className="ac-vol-btn"
              >
                {senderMuted || senderVolume === 0 ? (
                  <VolumeX className="ac-icon-sm ac-icon-rose" />
                ) : (
                  <Volume2 className="ac-icon-sm ac-icon-sky" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={100}
                value={senderMuted ? 0 : senderVolume}
                aria-label={t.senderVolLabel}
                onChange={(e) => handleSenderVolumeChange(Number(e.target.value))}
                className="ac-vol-slider"
              />
              <span className="ac-vol-pct">
                {senderMuted ? '0%' : `${senderVolume}%`}
              </span>
              {directCastTargetRef.current?.base.includes('127.0.0.1:') && (
                <button
                  type="button"
                  onClick={() => {
                    void handleSwapUsbDirection();
                  }}
                  aria-label={t.usbSwapDir}
                  title={t.usbSwapDir}
                  className="ac-vol-btn ac-vol-btn-end"
                >
                  <ArrowLeftRight className="ac-icon-sm ac-icon-sky" />
                </button>
              )}
            </div>
          )}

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

          <div className="ac-quick-row">
            <button
              type="button"
              onClick={handleOpenBluetoothPanel}
              className="ac-quick-btn ac-quick-btn-bt"
            >
              <Bluetooth className="ac-icon-sm" />
              <span className="ac-tool-mode-text">{t.bluetoothBtn}</span>
            </button>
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
          </div>

          <div className="ac-actions ac-actions-spaced">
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

            {(() => {
              const isWarn =
                !usbConnected &&
                !usbTethering &&
                ['adb_missing', 'unauthorized', 'offline', 'debugging_off'].includes(usbAdbStatus);
              return (
                <div
                  className={`ac-usb-status ${
                    usbConnected ? 'ac-usb-status-on' : isWarn ? 'ac-usb-status-warn' : ''
                  }`}
                >
                  <span
                    className={`ac-usb-dot ${
                      usbConnected ? 'ac-usb-dot-on' : isWarn ? 'ac-usb-dot-warn' : ''
                    }`}
                  />
                  <span>
                    {usbTethering
                      ? t.usbTetherActive
                      : usbConnected
                      ? t.usbConnected(usbDeviceName || 'USB Device')
                      : getUsbStatusText(usbAdbStatus)}
                  </span>
                </div>
              );
            })()}

            <div className="ac-usb-steps">
              <div className="ac-usb-step-gap">{t.usbStep1}</div>
              <div className="ac-usb-step-gap">{t.usbStep2}</div>
              {(() => {
                const bridgeIp = window.AndroidTVBridge?.getLocalIpAddress?.() || '';
                const bridgePort = window.AndroidTVBridge?.getLocalServerPort?.() || networkInfo?.port || 3000;
                const urls: string[] = [];
                if (usbConnected && isDesktopApp) {
                  urls.push('http://127.0.0.1:3001');
                }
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
                    <strong>{usbConnected && isDesktopApp ? 'USB:' : 'IP:'}</strong> {urls.join('  •  ')}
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
                          setPcFpsMode('auto');
                          try { localStorage.setItem('aircast_pc_fps', 'auto'); } catch {}
                        }}
                        className={`ac-sd-chip ${pcFpsMode === 'auto' ? 'ac-sd-chip-on' : ''}`}
                      >
                        {t.fpsAuto}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPcFpsMode('ultra');
                          try { localStorage.setItem('aircast_pc_fps', 'ultra'); } catch {}
                        }}
                        className={`ac-sd-chip ${pcFpsMode === 'ultra' ? 'ac-sd-chip-on' : ''}`}
                      >
                        {t.fpsUltra}
                      </button>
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
                <span className="ac-btn-text-gap">{t.usbCheckBtn}</span>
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
            </div>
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

            <p className="ac-note-text">{t.bluetoothNote}</p>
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
              <p className="ac-note-text">{t.netHelpNote}</p>
            </div>

            <div className="ac-sd-section">
              <span className="ac-field-label">{t.rescueHelpTitle}</span>
              <p className="ac-note-text">{t.rescueHelpDesc}</p>
            </div>

            <div className="ac-sd-section">
              <span className="ac-field-label">{t.miracastTitle}</span>
              <button
                type="button"
                onClick={handleOpenWirelessDisplay}
                className="ac-action-btn ac-action-btn-bt"
              >
                <Cast className="ac-icon-sm" />
                <span>{t.miracastOpenBtn}</span>
              </button>
              <div className="ac-usb-steps">
                <div className="ac-usb-step-gap">{t.miracastTvTip}</div>
                <div className="ac-usb-step-gap">{t.miracastPcTip}</div>
                <div>{t.miracastAndroidTip}</div>
              </div>
            </div>

            <div>
              {!isAndroidApp && !isInstalled && isInstallable && (
                <button
                  type="button"
                  onClick={install}
                  className="ac-sec-btn"
                >
                  <MonitorDown className="ac-icon-sm ac-icon-sky" />
                  <span className="ac-btn-text-gap">{t.installApp}</span>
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

      {/* Incoming Second / Additional Device Prompt (Switch vs Split-Screen vs Dismiss) */}
      {pendingSession && (
        <div className="ac-incoming-backdrop" onClick={dismissIncomingSession}>
          <div className="ac-incoming-card" onClick={(e) => e.stopPropagation()}>
            <h2 className="ac-incoming-title">{t.incomingTitle}</h2>
            <p className="ac-incoming-sub">{t.incomingDesc(pendingSession.senderName)}</p>
            <div className="ac-incoming-actions">
              <button
                type="button"
                onClick={acceptIncomingSwitch}
                className="ac-incoming-btn ac-incoming-btn-switch"
              >
                <ArrowLeftRight className="ac-icon-sm" />
                <span className="ac-btn-text-gap">{t.incomingSwitch}</span>
              </button>
              <button
                type="button"
                onClick={acceptIncomingSplit}
                className="ac-incoming-btn ac-incoming-btn-split"
              >
                <LayoutGrid className="ac-icon-sm" />
                <span className="ac-btn-text-gap">{t.incomingSplit}</span>
              </button>
              <button
                type="button"
                onClick={dismissIncomingSession}
                className="ac-incoming-btn ac-incoming-btn-deny"
              >
                {t.incomingDismiss}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
