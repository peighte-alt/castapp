import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  ExternalLink,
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
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const receiveVideoRef = useRef<HTMLVideoElement | null>(null);
  const sendStreamRef = useRef<MediaStream | null>(null);
  const sendPcRef = useRef<RTCPeerConnection | null>(null);
  const receivePcRef = useRef<RTCPeerConnection | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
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
    if (receiveVideoRef.current) {
      receiveVideoRef.current.srcObject = null;
    }
    if (receiveMode === 'mjpeg') {
      fetch(`/api/mirror/stop?pin=${encodeURIComponent(selfPin)}`, { method: 'POST' }).catch(
        () => {}
      );
    }
    setMjpegUrl('');
    setAudioStreamUrl('');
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
            if (receiveVideoRef.current && event.streams[0]) {
              receiveVideoRef.current.srcObject = event.streams[0];
              receiveVideoRef.current.play().catch(() => {});
              setReceiveMode('webrtc');
              setReceiveFrom(senderLabel);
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

  // Low-latency PCM16 live audio player for native Android casts
  useEffect(() => {
    if (receiveMode !== 'mjpeg' || !audioStreamUrl || isMuted) {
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
    audioCtxRef.current = ctx;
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
          src.connect(ctx.destination);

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
      ctx.close().catch(() => {});
      if (audioCtxRef.current === ctx) audioCtxRef.current = null;
    };
  }, [receiveMode, audioStreamUrl, isMuted, audioMeta.sampleRate, audioMeta.channels, stopPcmAudio]);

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
    const el = stageRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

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

  const adjustZoom = (delta: number) => {
    setDisplayZoom((prev) => Math.max(0.8, Math.min(2, Math.round((prev + delta) * 10) / 10)));
  };

  const resetDisplay = () => {
    setDisplayZoom(1);
    setDisplayMode('contain');
    try {
      localStorage.setItem('aircast_display_mode', 'contain');
    } catch {
      // ignore
    }
    showToast(`${t.fitMode} • 100%`, 'info');
  };

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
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
        if (e.key === '+' || e.key === '=') {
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
  }, [showHelp, receiveMode, stopReceiving]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      stopPcmAudio();
      sendStreamRef.current?.getTracks().forEach((tr) => tr.stop());
      sendPcRef.current?.close();
      receivePcRef.current?.close();
    };
  }, [stopPcmAudio]);

  const isReceiving = receiveMode !== 'idle';
  const isCasting = castState === 'casting' || nativeCasting;
  const isConnecting = castState === 'connecting';

  const statusText = isCasting
    ? t.projecting(targetName || 'TV')
    : isConnecting
    ? t.connecting(targetName || 'TV')
    : devices.length > 0
    ? t.foundMany(devices.length)
    : t.searching;

  return (
    <div className="min-h-screen bg-[#0B0D12] text-slate-100 flex flex-col justify-end sm:justify-center items-center p-4 sm:p-6">
      {/* Subtle Top Toast */}
      {toast && (
        <div
          aria-live="polite"
          className="fixed top-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-[#242833] border border-white/10 text-xs sm:text-sm text-white shadow-xl max-w-[90vw] truncate"
        >
          {toast.text}
        </div>
      )}

      {/* Full-Viewport Receiver Screen (activates automatically when another device casts here) */}
      <div
        ref={stageRef}
        onClick={() => {
          if (audioCtxRef.current?.state === 'suspended') {
            audioCtxRef.current.resume().catch(() => {});
          }
        }}
        className={`fixed inset-0 z-40 bg-black overflow-hidden items-center justify-center ${
          isReceiving ? 'flex' : 'hidden'
        }`}
      >
        {receiveMode === 'mjpeg' && mjpegUrl && (
          <img
            src={mjpegUrl}
            alt={receiveFrom}
            className={`w-full h-full transition-transform duration-150 ${
              displayMode === 'cover'
                ? 'object-cover'
                : displayMode === 'fill'
                ? 'object-fill'
                : 'object-contain'
            }`}
            style={{ transform: `scale(${displayZoom})` }}
          />
        )}
        <video
          ref={receiveVideoRef}
          autoPlay
          playsInline
          muted={isMuted}
          className={`w-full h-full transition-transform duration-150 ${
            displayMode === 'cover'
              ? 'object-cover'
              : displayMode === 'fill'
              ? 'object-fill'
              : 'object-contain'
          } ${receiveMode === 'webrtc' ? 'block' : 'hidden'}`}
          style={{ transform: `scale(${displayZoom})` }}
        />

        {/* Minimal Floating Receiver Controls (TV D-Pad friendly) */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="fixed top-4 right-4 left-4 sm:left-auto z-50 flex flex-wrap items-center justify-end gap-1.5 px-2.5 py-1.5 rounded-full bg-black/70 backdrop-blur-md border border-white/15"
        >
          <span className="hidden sm:inline-flex items-center gap-1.5 pl-1 pr-1.5 max-w-[150px]">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
            <span className="text-xs sm:text-sm text-white font-medium truncate">
              {t.receivingFrom(receiveFrom)}
            </span>
          </span>

          {/* Zoom Out / Reset % / Zoom In */}
          <button
            type="button"
            onClick={() => adjustZoom(-0.1)}
            aria-label={t.zoomOut}
            title={t.zoomOut}
            className="p-1.5 rounded-full hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] text-slate-200 cursor-pointer"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={resetDisplay}
            aria-label={t.resetZoom}
            title={t.resetZoom}
            className="px-1.5 py-1 rounded-full hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] text-[11px] font-semibold text-white tabular-nums cursor-pointer"
          >
            {Math.round(displayZoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => adjustZoom(0.1)}
            aria-label={t.zoomIn}
            title={t.zoomIn}
            className="p-1.5 rounded-full hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] text-slate-200 cursor-pointer"
          >
            <ZoomIn className="w-4 h-4" />
          </button>

          {/* Fit / Fill / Stretch Mode Toggle */}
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
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] text-white text-xs font-medium cursor-pointer"
          >
            <Scaling className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>
              {displayMode === 'contain'
                ? t.fitMode
                : displayMode === 'cover'
                ? t.coverMode
                : t.stretchMode}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsMuted((m) => {
                const next = !m;
                if (!next && audioCtxRef.current?.state === 'suspended') {
                  audioCtxRef.current.resume().catch(() => {});
                }
                return next;
              });
            }}
            aria-label="Mute"
            className="p-1.5 rounded-full hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] text-slate-200 cursor-pointer"
          >
            {isMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label="Fullscreen"
            className="p-1.5 rounded-full hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] text-slate-200 cursor-pointer"
          >
            {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={stopReceiving}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-500/20 hover:bg-rose-500/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 text-rose-300 text-xs font-medium cursor-pointer"
          >
            <Power className="w-3.5 h-3.5" />
            <span>{t.disconnect}</span>
          </button>
        </div>
      </div>

      {/* Main Wireless Projection Sheet (matches the calm, ultra-simple screenshot) */}
      {!isReceiving && (
        <main className="w-full max-w-[440px] rounded-[28px] bg-[#1C1E24] border border-white/[0.08] p-6 sm:p-7 shadow-2xl shadow-black/60 space-y-5">
          {/* Header Row: Title + Spinner */}
          <div className="flex items-center justify-between gap-4">
            <h1 className="text-[22px] sm:text-2xl font-semibold text-white tracking-tight">
              {t.title}
            </h1>
            {isCasting ? (
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0" />
            ) : (
              <Loader2 className="w-5 h-5 text-slate-300 animate-spin shrink-0" />
            )}
          </div>

          {/* Status + Helper Copy */}
          <div className="space-y-1.5">
            <p className="text-base text-white/95 font-medium">{statusText}</p>
            <p className="text-sm text-slate-400 leading-relaxed">{t.hint}</p>
          </div>

          {/* Discovered Devices List (shows automatically as phones/TVs/tablets/PCs appear on Wi-Fi) */}
          {devices.length > 0 && (
            <div className="space-y-2 max-h-[260px] overflow-y-auto pt-1">
              {devices.map((peer) => {
                const Icon = getDeviceIcon(peer.deviceType);
                const selected = targetName === peer.name && castState !== 'idle';
                return (
                  <button
                    key={peer.id}
                    type="button"
                    onClick={() => handleSelectDevice(peer)}
                    className={`w-full flex items-center justify-between gap-3 px-4 py-3.5 rounded-2xl border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#38BDF8]/15 border-[#38BDF8]/50 text-white'
                        : 'bg-[#252830] hover:bg-[#2D313B] border-white/[0.05] text-white'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className="w-5 h-5 text-[#38BDF8] shrink-0" />
                      <span className="truncate text-[15px] font-medium">{peer.name}</span>
                    </span>
                    <span className="text-xs text-slate-400 shrink-0">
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

          {/* Bottom 2-Button Action Row (matches Cancel / Help layout) */}
          <div className="grid grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              onClick={handleCancelOrStop}
              className="py-3 px-4 rounded-full bg-[#2E3138] hover:bg-[#3A3E47] text-[#38BDF8] text-[15px] font-medium transition-colors cursor-pointer"
            >
              {isCasting || isConnecting ? t.stop : t.cancel}
            </button>
            <button
              type="button"
              onClick={() => {
                setDraftName(deviceName);
                setShowHelp(true);
              }}
              className="py-3 px-4 rounded-full bg-[#2E3138] hover:bg-[#3A3E47] text-[#38BDF8] text-[15px] font-medium transition-colors cursor-pointer"
            >
              {t.help}
            </button>
          </div>
        </main>
      )}

      {/* Minimal Help Modal */}
      {showHelp && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          onClick={() => setShowHelp(false)}
        >
          <div
            className="w-full max-w-[440px] rounded-[28px] bg-[#1C1E24] border border-white/10 p-6 space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-semibold text-white">{t.helpTitle}</h2>
              <button
                type="button"
                onClick={() => setShowHelp(false)}
                aria-label={t.close}
                className="p-2 rounded-full bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-slate-300 leading-relaxed">{t.helpDesc}</p>

            {/* Rename this device */}
            <div className="space-y-2">
              <label htmlFor="device-name-input" className="text-xs text-slate-400 block">
                {t.thisDevice}
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="device-name-input"
                  type="text"
                  value={draftName}
                  maxLength={40}
                  onChange={(e) => setDraftName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveName();
                  }}
                  className="flex-1 rounded-xl bg-[#111318] border border-white/10 px-3.5 py-2.5 text-sm text-white"
                />
                <button
                  type="button"
                  onClick={handleSaveName}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#38BDF8] hover:bg-[#7DD3FC] text-[#0B0D12] text-sm font-semibold cursor-pointer shrink-0"
                >
                  <Check className="w-4 h-4" />
                  <span>{t.save}</span>
                </button>
              </div>
            </div>

            {/* Secondary quick actions */}
            <div className="space-y-2 pt-1">
              {typeof window !== 'undefined' && window.AndroidTVBridge?.openSystemCastSettings && (
                <button
                  type="button"
                  onClick={() => window.AndroidTVBridge?.openSystemCastSettings?.()}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#2E3138] hover:bg-[#3A3E47] text-sm text-white cursor-pointer"
                >
                  <ExternalLink className="w-4 h-4 text-[#38BDF8]" />
                  <span>{t.systemCast}</span>
                </button>
              )}

              {!isAndroidApp && !isInstalled && isInstallable && (
                <button
                  type="button"
                  onClick={install}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#2E3138] hover:bg-[#3A3E47] text-sm text-white cursor-pointer"
                >
                  <Download className="w-4 h-4 text-[#38BDF8]" />
                  <span>{t.installApp}</span>
                </button>
              )}

              {!isAndroidApp && (
                <button
                  type="button"
                  onClick={handleDownloadApkZip}
                  disabled={downloadingZip}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#2E3138] hover:bg-[#3A3E47] disabled:opacity-50 text-sm text-white cursor-pointer"
                >
                  <Download className="w-4 h-4 text-[#38BDF8]" />
                  <span>{downloadingZip ? '...' : t.downloadApk}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setLang((prev) => (prev === 'km' ? 'en' : 'km'))}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#252830] hover:bg-[#2E3138] text-sm text-slate-300 cursor-pointer"
              >
                <Globe className="w-4 h-4" />
                <span>{t.langSwitch}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
