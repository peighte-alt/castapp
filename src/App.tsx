import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Laptop,
  Loader2,
  Maximize,
  Minimize,
  Power,
  Scaling,
  Smartphone,
  Tablet,
  Tv,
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
  const [deviceName, setDeviceName] = useState<string>(() =>
    loadSavedReceiverName(detectDeviceKind())
  );
  const [draftName, setDraftName] = useState(deviceName);
  const [showHelp, setShowHelp] = useState(false);
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [udpPeers, setUdpPeers] = useState<DiscoveredPeer[]>([]);
  const [latestSignal, setLatestSignal] = useState<SignalMessage | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Sending state
  const [castState, setCastState] = useState<'idle' | 'connecting' | 'casting'>('idle');
  const [targetName, setTargetName] = useState('');
  const [nativeCasting, setNativeCasting] = useState(false);

  // Receiving state (auto fullscreen when another device casts here)
  const [receiveMode, setReceiveMode] = useState<'idle' | 'webrtc' | 'mjpeg'>('idle');
  const [receiveFrom, setReceiveFrom] = useState('');
  const [mjpegUrl, setMjpegUrl] = useState('');
  const [audioStreamUrl, setAudioStreamUrl] = useState('');
  const [audioMeta, setAudioMeta] = useState<{ sampleRate: number; channels: number }>({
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
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const isMutedRef = useRef<boolean>(false);
  const audioAbortRef = useRef<AbortController | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const { isInstallable, isInstalled, install } = usePWAInstall();
  const isAndroidApp =
    typeof window !== 'undefined' && Boolean(window.AndroidTVBridge);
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

  // Fetch local network info when backed by Express or LocalLanServer
  useEffect(() => {
    if (window.location.hostname === 'appassets.androidplatform.net') return;
    fetch('/api/network-info')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: NetworkInfo | null) => {
        if (data) setNetworkInfo(data);
      })
      .catch(() => {});
  }, []);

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

  // Announce this device via UDP broadcast inside Android APK
  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.AndroidTVBridge?.updateDiscoveryInfo?.(deviceName, deviceKind, selfPin);
  }, [deviceName, deviceKind, selfPin]);

  // Poll UDP-discovered peers every 1 second inside Android APK
  useEffect(() => {
    if (typeof window === 'undefined' || !window.AndroidTVBridge?.getDiscoveredPeersJson) {
      return;
    }
    const poll = () => {
      try {
        const raw = window.AndroidTVBridge?.getDiscoveredPeersJson?.() || '[]';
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
      } catch {
        // ignore parse error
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
    setMjpegUrl('');
    setAudioStreamUrl('');
    setShowToolbar(true);
    setReceiveMode('idle');
    setReceiveFrom('');
  }, [receiveMode, selfPin, stopPcmAudio]);

  const stopCasting = useCallback(() => {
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
  }, [nativeCasting, sendSignal]);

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
        setAudioStreamUrl(latestSignal.audioUrl);
        if (latestSignal.sampleRate || latestSignal.channels) {
          setAudioMeta({
            sampleRate: latestSignal.sampleRate || 44100,
            channels: latestSignal.channels === 1 ? 1 : 2,
          });
        }
      }
      setReceiveMode('mjpeg');
      setReceiveFrom(senderLabel);
      setShowToolbar(true);
      setShowHelp(false);
      return;
    }

    if (latestSignal.type === 'mirror:audio-started') {
      const url =
        latestSignal.audioUrl || `/api/mirror/audio-stream?pin=${encodeURIComponent(selfPin)}`;
      setAudioMeta({
        sampleRate: latestSignal.sampleRate || 44100,
        channels: latestSignal.channels === 1 ? 1 : 2,
      });
      setAudioStreamUrl(url);
      return;
    }

    if (latestSignal.type === 'mirror:stopped') {
      stopPcmAudio();
      setMjpegUrl('');
      setAudioStreamUrl('');
      setReceiveMode('idle');
      setReceiveFrom('');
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

  // Low-latency PCM16 live audio player for native Android casts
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
    let leftover = new Uint8Array(0);

    (async () => {
      try {
        const sep = audioStreamUrl.includes('?') ? '&' : '?';
        const res = await fetch(`${audioStreamUrl}${sep}t=${Date.now()}`, {
          signal: controller.signal,
          cache: 'no-store',
        });
        if (!res.ok || !res.body) return;

        const srHeader = Number(res.headers.get('X-Audio-Sample-Rate'));
        const chHeader = Number(res.headers.get('X-Audio-Channels'));
        const sampleRate =
          srHeader === 48000 || srHeader === 44100 || srHeader === 24000 || srHeader === 16000
            ? srHeader
            : audioMeta.sampleRate;
        const channels = chHeader === 1 || chHeader === 2 ? chHeader : audioMeta.channels;
        const frameBytes = channels * 2; // 16-bit PCM per frame

        const reader = res.body.getReader();
        while (!controller.signal.aborted) {
          const { value, done } = await reader.read();
          if (done || !value) break;

          const combined = new Uint8Array(leftover.length + value.length);
          combined.set(leftover, 0);
          combined.set(value, leftover.length);

          const usableBytes = combined.length - (combined.length % frameBytes);
          if (usableBytes <= 0) {
            leftover = combined;
            continue;
          }
          leftover = combined.slice(usableBytes);

          const totalFrames = usableBytes / frameBytes;
          const view = new DataView(combined.buffer, combined.byteOffset, usableBytes);
          const audioBuf = ctx.createBuffer(channels, totalFrames, sampleRate);

          for (let ch = 0; ch < channels; ch++) {
            const channelData = audioBuf.getChannelData(ch);
            for (let i = 0; i < totalFrames; i++) {
              channelData[i] = view.getInt16(i * frameBytes + ch * 2, true) / 32768;
            }
          }

          if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
          }

          const src = ctx.createBufferSource();
          src.buffer = audioBuf;
          src.connect(gainNode);

          const now = ctx.currentTime;
          // Tight sync clamp: jump to live edge if lag exceeds 0.18s or underflows
          if (nextStartTime < now + 0.015 || nextStartTime - now > 0.18) {
            nextStartTime = now + 0.035;
          }
          src.start(nextStartTime);
          nextStartTime += audioBuf.duration;
        }
      } catch {
        // stream aborted or disconnected
      }
    })();

    return () => {
      controller.abort();
      if (audioAbortRef.current === controller) audioAbortRef.current = null;
      if (gainNodeRef.current === gainNode) gainNodeRef.current = null;
      ctx.close().catch(() => {});
      if (audioCtxRef.current === ctx) audioCtxRef.current = null;
    };
  }, [receiveMode, audioStreamUrl, audioMeta.sampleRate, audioMeta.channels, stopPcmAudio]);

  // One-tap project to any discovered device
  const handleSelectDevice = async (peer: DiscoveredPeer) => {
    setTargetName(peer.name);
    setCastState('connecting');

    // Inside Android APK -> real native MediaProjection HD video + internal audio directly to peer's LAN server!
    if (canNativeCast && window.AndroidTVBridge?.startNativeScreenCast) {
      const serverUrl =
        peer.serverUrl || (peer.ip ? `http://${peer.ip}:${peer.port || 3000}` : window.location.origin);
      const started = window.AndroidTVBridge.startNativeScreenCast(
        serverUrl,
        peer.pin,
        deviceName,
        'hd'
      );
      if (!started) {
        setCastState('idle');
        setTargetName('');
        showToast(t.unsupportedCast, 'warning');
      }
      return;
    }

    // Browser / Computer -> crisp 1080p60 getDisplayMedia + stereo audio over WebRTC!
    if (!supportsDisplayMedia) {
      setCastState('idle');
      setTargetName('');
      showToast(t.unsupportedCast, 'warning');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          frameRate: { ideal: 60, max: 60 },
        },
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      sendStreamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      if (track) track.onended = () => stopCasting();

      if (!wsConnected) {
        stopCasting();
        showToast(t.unsupportedCast, 'warning');
        return;
      }

      sendSignal({ type: 'room:join', pin: peer.pin, name: deviceName });
    } catch {
      stopCasting();
    }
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
      if (e.key === 'Escape') {
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        } else if (showHelp) {
          setShowHelp(false);
        } else if (receiveMode !== 'idle') {
          stopReceiving();
        }
      } else if (receiveMode !== 'idle') {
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
  }, [showHelp, receiveMode, showToolbar, stopReceiving, revealToolbar, adjustZoom, resetDisplay]);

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
              src={mjpegUrl}
              alt={receiveFrom}
              className={`ac-media ${mediaFitClass}`}
              style={{
                transform: `scale(${displayZoom})`,
                WebkitTransform: `scale(${displayZoom})`,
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
        </main>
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
