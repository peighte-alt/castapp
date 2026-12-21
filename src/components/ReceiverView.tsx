import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Activity,
  Cable,
  Check,
  Copy,
  Laptop,
  Maximize,
  MonitorPlay,
  Pencil,
  Play,
  Power,
  RefreshCw,
  RotateCw,
  Scaling,
  Smartphone,
  Square,
  Sun,
  Tablet,
  Tv,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { copy } from '../i18n/copy';
import { copyToClipboard, generatePin } from '../utils/clipboard';
import {
  detectDeviceKind,
  getDeviceKindLabel,
  loadSavedReceiverName,
  saveReceiverName,
} from '../utils/device';
import type { Lang, NetworkInfo, StreamStats } from '../types/aircast';
import type { SignalMessage } from '../hooks/useSignalingSocket';

interface ReceiverViewProps {
  lang: Lang;
  networkInfo: NetworkInfo | null;
  wsConnected: boolean;
  sendSignal: (payload: Record<string, unknown>) => boolean;
  latestSignal: SignalMessage | null;
  onToast: (text: string, tone?: 'info' | 'success' | 'warning' | 'error') => void;
}

const RTC_CONFIG: RTCConfiguration = { iceServers: [] };
const ASPECT_MODES: Array<'contain' | 'cover' | 'fill'> = ['contain', 'cover', 'fill'];
const ASPECT_LABELS = ['Fit', 'Fill', 'Stretch'];

export function ReceiverView({
  lang,
  networkInfo,
  wsConnected,
  sendSignal,
  latestSignal,
  onToast,
}: ReceiverViewProps) {
  const t = copy[lang];
  const [pin, setPin] = useState<string>(() => generatePin());
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [mode, setMode] = useState<'idle' | 'demo' | 'connected' | 'mjpeg'>('idle');
  const [mjpegUrl, setMjpegUrl] = useState<string>('');
  const [sourceName, setSourceName] = useState<string>('');
  const [showStats, setShowStats] = useState(false);
  const [aspectIndex, setAspectIndex] = useState(0);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [showManualSdp, setShowManualSdp] = useState(false);
  const [offerInput, setOfferInput] = useState('');
  const [answerOutput, setAnswerOutput] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [stats, setStats] = useState<StreamStats>({
    resolution: '1280x720',
    fps: 60,
    latencyMs: 11,
    bitrateMbps: '6.2',
    audioEnabled: true,
  });

  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const demoRafRef = useRef<number | null>(null);
  const demoStatsTimerRef = useRef<number | null>(null);
  const realStatsTimerRef = useRef<number | null>(null);
  const prevBytesRef = useRef<{ bytes: number; ts: number } | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  const [deviceKind] = useState(() => detectDeviceKind());
  const [deviceName, setDeviceName] = useState<string>(() =>
    loadSavedReceiverName(detectDeviceKind())
  );
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');

  const DeviceIcon =
    deviceKind === 'tv'
      ? Tv
      : deviceKind === 'tablet'
      ? Tablet
      : deviceKind === 'phone'
      ? Smartphone
      : Laptop;

  const isAndroidApp =
    typeof window !== 'undefined' && Boolean(window.AndroidTVBridge);
  const localServerRunning =
    !isAndroidApp ||
    (typeof window.AndroidTVBridge?.isLocalServerRunning === 'function'
      ? window.AndroidTVBridge.isLocalServerRunning()
      : false);
  const bridgePort =
    (typeof window !== 'undefined' &&
      typeof window.AndroidTVBridge?.getLocalServerPort === 'function' &&
      window.AndroidTVBridge.getLocalServerPort()) ||
    networkInfo?.port ||
    3000;
  const bridgeIp =
    typeof window !== 'undefined' && window.AndroidTVBridge?.getLocalIpAddress
      ? window.AndroidTVBridge.getLocalIpAddress()
      : '';

  const baseOrigin = isAndroidApp
    ? localServerRunning && bridgeIp
      ? `http://${bridgeIp}:${bridgePort}`
      : ''
    : networkInfo?.primaryOrigin || window.location.origin;

  const pairingUrl = baseOrigin
    ? `${baseOrigin}/?mode=sender&pin=${encodeURIComponent(pin)}`
    : `AIRCAST-PIN:${pin}`;

  // Register room with local signaling WebSocket server
  useEffect(() => {
    if (!wsConnected) return;
    sendSignal({
      type: 'room:register',
      pin,
      name: deviceName,
      deviceType: deviceKind,
    });
  }, [wsConnected, pin, deviceName, deviceKind, sendSignal]);

  const commitDeviceName = () => {
    const cleaned = saveReceiverName(draftName);
    if (cleaned) {
      setDeviceName(cleaned);
      onToast(
        lang === 'km' ? `បានប្តូរឈ្មោះទៅ "${cleaned}"` : `Renamed receiver to "${cleaned}"`,
        'success'
      );
    }
    setEditingName(false);
  };

  // Generate offline QR code data URL using local qrcode library (no CDN)
  useEffect(() => {
    let active = true;
    QRCode.toDataURL(pairingUrl, {
      width: 200,
      margin: 2,
      color: { dark: '#090C12', light: '#FFFFFF' },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [pairingUrl]);

  const stopDemo = useCallback(() => {
    if (demoRafRef.current) {
      cancelAnimationFrame(demoRafRef.current);
      demoRafRef.current = null;
    }
    if (demoStatsTimerRef.current) {
      window.clearInterval(demoStatsTimerRef.current);
      demoStatsTimerRef.current = null;
    }
  }, []);

  const stopRealStats = useCallback(() => {
    if (realStatsTimerRef.current) {
      window.clearInterval(realStatsTimerRef.current);
      realStatsTimerRef.current = null;
    }
    prevBytesRef.current = null;
  }, []);

  const startRealStats = useCallback((pc: RTCPeerConnection) => {
    stopRealStats();
    realStatsTimerRef.current = window.setInterval(async () => {
      try {
        const report = await pc.getStats();
        let res = '--';
        let fps = 0;
        let bitrate = '0.0';
        let rtt = 0;

        report.forEach((stat) => {
          if (stat.type === 'inbound-rtp' && stat.kind === 'video') {
            if (stat.frameWidth && stat.frameHeight) {
              res = `${stat.frameWidth}x${stat.frameHeight}`;
            }
            if (typeof stat.framesPerSecond === 'number') {
              fps = Math.round(stat.framesPerSecond);
            }
            if (typeof stat.bytesReceived === 'number' && typeof stat.timestamp === 'number') {
              if (prevBytesRef.current) {
                const dt = (stat.timestamp - prevBytesRef.current.ts) / 1000;
                if (dt > 0) {
                  const mbps = ((stat.bytesReceived - prevBytesRef.current.bytes) * 8) / dt / 1_000_000;
                  bitrate = Math.max(0, mbps).toFixed(1);
                }
              }
              prevBytesRef.current = { bytes: stat.bytesReceived, ts: stat.timestamp };
            }
          }
          if (stat.type === 'candidate-pair' && stat.state === 'succeeded') {
            if (typeof stat.currentRoundTripTime === 'number') {
              rtt = Math.round(stat.currentRoundTripTime * 1000);
            }
          }
        });

        setStats((prev) => ({
          ...prev,
          resolution: res === '--' ? prev.resolution : res,
          fps: fps || prev.fps,
          latencyMs: rtt || prev.latencyMs,
          bitrateMbps: bitrate,
        }));
      } catch {
        // Ignore transient stats errors
      }
    }, 1000);
  }, [stopRealStats]);

  const disconnectAll = useCallback(() => {
    stopDemo();
    stopRealStats();
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (mode === 'mjpeg') {
      fetch(`/api/mirror/stop?pin=${encodeURIComponent(pin)}`, { method: 'POST' }).catch(() => {});
    }
    setMjpegUrl('');
    setMode('idle');
    setSourceName('');
    setShowStats(false);
    setAnswerOutput('');
  }, [mode, pin, stopDemo, stopRealStats]);

  const createPeerConnection = useCallback(
    (senderLabel: string, useWsIce: boolean) => {
      stopDemo();
      stopRealStats();
      if (pcRef.current) {
        pcRef.current.close();
      }
      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcRef.current = pc;

      pc.ontrack = (event) => {
        if (videoRef.current && event.streams[0]) {
          videoRef.current.srcObject = event.streams[0];
          videoRef.current.play().catch(() => {});
          setMode('connected');
          setSourceName(senderLabel);
          setShowStats(true);
          startRealStats(pc);
          onToast(
            lang === 'km'
              ? `កំពុងទទួលអេក្រង់ពី ${senderLabel}`
              : `Receiving stream from ${senderLabel}`,
            'success'
          );
        }
      };

      pc.onicecandidate = (event) => {
        if (useWsIce && event.candidate) {
          sendSignal({
            type: 'signal:ice',
            payload: event.candidate.toJSON(),
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          if (pcRef.current === pc) {
            setMode('idle');
            setSourceName('');
            stopRealStats();
          }
        }
      };

      return pc;
    },
    [lang, onToast, sendSignal, startRealStats, stopDemo, stopRealStats]
  );

  // Handle incoming WebSocket signaling messages for Receiver mode
  useEffect(() => {
    if (!latestSignal) return;

    if (latestSignal.type === 'peer:joined') {
      const name = latestSignal.name || 'Sender Device';
      onToast(
        lang === 'km' ? `${name} បានភ្ជាប់មកកាន់ TV` : `${name} joined this TV`,
        'info'
      );
      return;
    }

    if (latestSignal.type === 'mirror:started') {
      stopDemo();
      stopRealStats();
      const senderLabel = latestSignal.senderName || 'Android Phone';
      const streamPath =
        (latestSignal as SignalMessage & { streamUrl?: string }).streamUrl ||
        `/api/mirror/stream?pin=${encodeURIComponent(pin)}`;
      const sep = streamPath.includes('?') ? '&' : '?';
      setMjpegUrl(`${streamPath}${sep}t=${Date.now()}`);
      setMode('mjpeg');
      setSourceName(senderLabel);
      setShowStats(false);
      onToast(
        lang === 'km'
          ? `កំពុងទទួលអេក្រង់ពី ${senderLabel}`
          : `Receiving screen from ${senderLabel}`,
        'success'
      );
      return;
    }

    if (latestSignal.type === 'mirror:stopped') {
      setMjpegUrl('');
      setMode('idle');
      setSourceName('');
      onToast(
        lang === 'km' ? 'ទូរសព្ទបានបញ្ឈប់ការបញ្ចាំង' : 'Phone stopped mirroring',
        'info'
      );
      return;
    }

    if (latestSignal.type === 'peer:left' && latestSignal.role === 'sender') {
      if (mode === 'connected') {
        disconnectAll();
        onToast(
          lang === 'km' ? 'ឧបករណ៍ផ្ញើបានផ្តាច់ការតភ្ជាប់' : 'Sender disconnected',
          'warning'
        );
      }
      return;
    }

    if (latestSignal.type === 'signal:offer' && latestSignal.payload) {
      const senderLabel = latestSignal.senderName || 'Wi-Fi Sender';
      (async () => {
        try {
          const pc = createPeerConnection(senderLabel, true);
          await pc.setRemoteDescription(
            new RTCSessionDescription(latestSignal.payload as RTCSessionDescriptionInit)
          );
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendSignal({
            type: 'signal:answer',
            payload: pc.localDescription,
          });
        } catch {
          onToast(
            lang === 'km' ? 'មិនអាចតភ្ជាប់ WebRTC Offer បានទេ' : 'Failed to negotiate WebRTC offer',
            'error'
          );
        }
      })();
      return;
    }

    if (latestSignal.type === 'signal:ice' && latestSignal.payload && pcRef.current) {
      pcRef.current
        .addIceCandidate(new RTCIceCandidate(latestSignal.payload as RTCIceCandidateInit))
        .catch(() => {});
    }
  }, [latestSignal, mode, createPeerConnection, disconnectAll, sendSignal, lang, onToast]);

  // Built-in Canvas Demo Preview for testing TV layout, rotation, aspect, and stats
  const startDemo = () => {
    disconnectAll();
    setMode('demo');
    setSourceName('Demo Device · 60fps Test');
    setShowStats(true);

    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let tick = 0;
    const draw = () => {
      tick += 0.032;
      const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      grad.addColorStop(0, '#090C12');
      grad.addColorStop(0.5, '#0F1B2E');
      grad.addColorStop(1, '#091420');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Subtle concentric broadcast rings
      for (let i = 0; i < 4; i++) {
        const radius = 140 + i * 74 + Math.sin(tick + i * 0.9) * 18;
        ctx.beginPath();
        ctx.arc(canvas.width / 2, canvas.height / 2, radius, 0, Math.PI * 2);
        ctx.strokeStyle = i % 2 === 0 ? 'rgba(34, 211, 238, 0.16)' : 'rgba(148, 163, 184, 0.10)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Mirrored phone silhouette
      const pw = 250;
      const ph = 490;
      const px = (canvas.width - pw) / 2;
      const py = (canvas.height - ph) / 2 + Math.sin(tick * 1.1) * 6;

      ctx.fillStyle = '#141D2E';
      ctx.strokeStyle = '#22D3EE';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(px, py, pw, ph, 32);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#090C12';
      ctx.beginPath();
      ctx.roundRect(px + 12, py + 12, pw - 24, ph - 24, 22);
      ctx.fill();

      ctx.fillStyle = '#F8FAFC';
      ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('AirCast Mirroring', canvas.width / 2, py + 86);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '400 13px "JetBrains Mono", monospace';
      ctx.fillText('LAN P2P · 1280×720', canvas.width / 2, py + 114);

      for (let b = 0; b < 8; b++) {
        const bh = 18 + Math.abs(Math.sin(tick * 3.1 + b * 0.65)) * 78;
        const bx = px + 44 + b * 21;
        const by = py + 280 - bh / 2;
        ctx.fillStyle = b % 2 === 0 ? '#22D3EE' : '#0891B2';
        ctx.beginPath();
        ctx.roundRect(bx, by, 10, bh, 5);
        ctx.fill();
      }

      ctx.fillStyle = '#34D399';
      ctx.font = '600 13px "JetBrains Mono", monospace';
      ctx.fillText('60 FPS TEST SIGNAL', canvas.width / 2, py + 410);

      demoRafRef.current = requestAnimationFrame(draw);
    };
    draw();

    demoStatsTimerRef.current = window.setInterval(() => {
      setStats({
        resolution: '1280x720',
        fps: 59 + Math.floor(Math.random() * 2),
        latencyMs: 9 + Math.floor(Math.random() * 5),
        bitrateMbps: (5.8 + Math.random() * 1.1).toFixed(1),
        audioEnabled: !isMuted,
      });
    }, 950);
  };

  // Manual zero-server SDP Offer handling
  const handleManualOffer = async () => {
    if (!offerInput.trim()) {
      onToast(
        lang === 'km' ? 'សូមបិទភ្ជាប់ Offer SDP ជាមុនសិន' : 'Paste an Offer SDP first',
        'warning'
      );
      return;
    }
    try {
      const parsed = JSON.parse(offerInput.trim()) as RTCSessionDescriptionInit;
      const pc = createPeerConnection('Manual SDP Device', false);
      pc.onicecandidate = (event) => {
        if (!event.candidate && pc.localDescription) {
          setAnswerOutput(JSON.stringify(pc.localDescription));
          onToast(
            lang === 'km' ? 'បានបង្កើត Answer SDP រួចរាល់' : 'Answer SDP generated',
            'success'
          );
        }
      };
      await pc.setRemoteDescription(new RTCSessionDescription(parsed));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
    } catch {
      onToast(
        lang === 'km' ? 'ទម្រង់ Offer SDP មិនត្រឹមត្រូវ' : 'Invalid Offer SDP JSON',
        'error'
      );
    }
  };

  const toggleWakeLock = async () => {
    if (window.AndroidTVBridge?.setKeepScreenOn) {
      const next = !wakeLockActive;
      window.AndroidTVBridge.setKeepScreenOn(next);
      setWakeLockActive(next);
      onToast(next ? t.keepAwakeOn : t.keepAwakeOff, 'info');
      return;
    }
    try {
      if (wakeLockActive && wakeLockRef.current) {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
        setWakeLockActive(false);
      } else if ('wakeLock' in navigator) {
        const lock = await (
          navigator as Navigator & {
            wakeLock: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
          }
        ).wakeLock.request('screen');
        wakeLockRef.current = lock;
        setWakeLockActive(true);
        onToast(t.keepAwakeOn, 'success');
      } else {
        onToast(
          lang === 'km'
            ? 'Browser នេះមិនគាំទ្រ Wake Lock ទេ — APK Android TV នឹងបើកស្វ័យប្រវត្តិ'
            : 'Wake Lock unsupported in this browser — enabled natively in the Android TV APK',
          'info'
        );
      }
    } catch {
      setWakeLockActive(false);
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

  const handleCopyUrl = async () => {
    if (!baseOrigin) {
      onToast(
        lang === 'km'
          ? 'សូមភ្ជាប់ Wi-Fi ឬដំឡើង APK កំណែថ្មីដែលមាន LAN Server'
          : 'Connect to Wi-Fi or install the latest APK with built-in LAN server',
        'warning'
      );
      return;
    }
    const ok = await copyToClipboard(pairingUrl);
    if (ok) {
      setCopiedUrl(true);
      onToast(lang === 'km' ? 'បានចម្លងតំណ LAN' : 'LAN URL copied', 'success');
      window.setTimeout(() => setCopiedUrl(false), 1800);
    }
  };

  useEffect(() => {
    return () => {
      stopDemo();
      stopRealStats();
      pcRef.current?.close();
      wakeLockRef.current?.release().catch(() => {});
    };
  }, [stopDemo, stopRealStats]);

  const videoFit = ASPECT_MODES[aspectIndex];
  const videoTransform = `rotate(${rotationDeg}deg) scale(${rotationDeg === 90 || rotationDeg === 270 ? 0.56 : 1})`;

  return (
    <div className="space-y-6">
      {/* Main 16:9 Stage + Pairing Rail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-4">
          <div
            ref={stageRef}
            className="relative w-full aspect-video rounded-2xl overflow-hidden bg-[#06080D] border border-slate-800/90 flex items-center justify-center"
          >
            {/* Idle Universal Receiver Stage */}
            {mode === 'idle' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-5 py-8 bg-gradient-to-b from-[#0C1220] to-[#06080D]">
                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-cyan-500/10 border border-cyan-500/25 flex items-center justify-center mb-4">
                  <DeviceIcon className="w-7 h-7 sm:w-8 sm:h-8 text-cyan-400" />
                </div>
                <div className="text-xs font-medium text-cyan-300 mb-1.5">
                  {getDeviceKindLabel(deviceKind, lang)} · {deviceName}
                </div>
                <h1 className="text-lg sm:text-2xl font-semibold text-white tracking-tight text-balance max-w-lg">
                  {t.receiverTitle}
                </h1>
                <p className="text-xs sm:text-sm text-slate-400 mt-2 max-w-md leading-relaxed">
                  {t.receiverSubtitle}
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-slate-500">
                  <span>{lang === 'km' ? 'ទូរសព្ទ' : 'Phone'}</span>
                  <span aria-hidden="true">·</span>
                  <span>Tablet</span>
                  <span aria-hidden="true">·</span>
                  <span>Android TV</span>
                  <span aria-hidden="true">·</span>
                  <span>{lang === 'km' ? 'កុំព្យូទ័រ' : 'Computer'}</span>
                </div>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={startDemo}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-[#090C12] text-sm font-semibold transition-colors cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>{t.demoBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowManualSdp((v) => !v)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-200 text-sm font-medium border border-slate-700/80 transition-colors cursor-pointer"
                  >
                    <Cable className="w-4 h-4 text-cyan-400" />
                    <span>{t.manualSdpBtn}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Incoming Live Native Android Screen Mirror (MJPEG) */}
            {mode === 'mjpeg' && mjpegUrl && (
              <img
                src={mjpegUrl}
                alt={`Live screen mirror from ${sourceName}`}
                style={{ objectFit: videoFit, transform: videoTransform }}
                className="w-full h-full transition-transform duration-300"
              />
            )}

            {/* Incoming Live WebRTC Video */}
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted={isMuted}
              style={{ objectFit: videoFit, transform: videoTransform }}
              className={`w-full h-full transition-transform duration-300 ${mode === 'connected' ? 'block' : 'hidden'}`}
            />

            {/* Canvas Demo Test Signal */}
            <canvas
              ref={canvasRef}
              style={{ objectFit: videoFit, transform: videoTransform }}
              className={`w-full h-full transition-transform duration-300 ${mode === 'demo' ? 'block' : 'hidden'}`}
            />

            {/* Live Stream Stats Overlay (only when streaming & toggled) */}
            {mode !== 'idle' && showStats && (
              <div className="absolute top-4 left-4 z-20 flex flex-wrap items-center gap-x-4 gap-y-1 px-3.5 py-2 rounded-lg bg-[#090C12]/85 backdrop-blur-md border border-slate-700/70 text-xs font-mono tabular-nums text-slate-200">
                <span className="text-white font-semibold">{stats.resolution}</span>
                <span className="text-cyan-400">{stats.fps} fps</span>
                <span className="text-emerald-400">{stats.latencyMs} ms</span>
                <span className="text-slate-300">{stats.bitrateMbps} Mbps</span>
                <span className={isMuted ? 'text-rose-400' : 'text-emerald-400'}>
                  {isMuted ? 'Muted' : 'Audio'}
                </span>
              </div>
            )}

            {/* Active Source Label */}
            {mode !== 'idle' && (
              <div className="absolute top-4 right-4 z-20 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#090C12]/85 backdrop-blur-md border border-slate-700/70 text-xs text-slate-200">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>{sourceName}</span>
              </div>
            )}
          </div>

          {/* TV Remote Control Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-[#111722] border border-slate-800/80">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={mode === 'demo' ? disconnectAll : startDemo}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-slate-800/80 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
              >
                {mode === 'demo' ? (
                  <Square className="w-3.5 h-3.5 text-rose-400" />
                ) : (
                  <MonitorPlay className="w-3.5 h-3.5 text-cyan-400" />
                )}
                <span>{mode === 'demo' ? t.stopDemoBtn : t.demoBtn}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowStats((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  showStats
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                    : 'bg-slate-800/80 hover:bg-slate-700 text-slate-200'
                }`}
              >
                <Activity className="w-3.5 h-3.5" />
                <span>{t.statsBtn}</span>
              </button>
              <button
                type="button"
                onClick={() => setAspectIndex((i) => (i + 1) % ASPECT_MODES.length)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-slate-800/80 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
              >
                <Scaling className="w-3.5 h-3.5" />
                <span>{ASPECT_LABELS[aspectIndex]}</span>
              </button>
              <button
                type="button"
                onClick={() => setRotationDeg((d) => (d + 90) % 360)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-slate-800/80 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span className="tabular-nums">{rotationDeg}°</span>
              </button>
              <button
                type="button"
                onClick={() => setIsMuted((m) => !m)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-slate-800/80 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
              >
                {isMuted ? (
                  <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                )}
                <span className="hidden sm:inline">{isMuted ? t.unmuteBtn : t.muteBtn}</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleWakeLock}
                title={wakeLockActive ? t.keepAwakeOn : t.keepAwakeOff}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  wakeLockActive
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'bg-slate-800/80 hover:bg-slate-700 text-slate-200'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span className="hidden md:inline">
                  {wakeLockActive ? t.keepAwakeOn : t.keepAwakeOff}
                </span>
              </button>
              <button
                type="button"
                onClick={toggleFullscreen}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-slate-800/80 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
              >
                <Maximize className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t.fullscreenBtn}</span>
              </button>
              {mode !== 'idle' && (
                <button
                  type="button"
                  onClick={disconnectAll}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 transition-colors cursor-pointer"
                >
                  <Power className="w-3.5 h-3.5" />
                  <span>{t.disconnectBtn}</span>
                </button>
              )}
            </div>
          </div>

          {/* Zero-Server Manual WebRTC SDP Panel */}
          {showManualSdp && (
            <div className="rounded-2xl bg-[#111722] border border-slate-800/90 p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-white">{t.manualSdpBtn}</h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {lang === 'km'
                      ? 'សម្រាប់ការតភ្ជាប់ P2P ដោយផ្ទាល់ 100% ដោយមិនឆ្លងកាត់ម៉ាស៊ីនបម្រើ'
                      : 'Direct peer-to-peer copy/paste handshake when no signaling server is available'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowManualSdp(false)}
                  aria-label="Close"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-xs font-medium text-slate-300 block">
                    {lang === 'km' ? '1. បិទភ្ជាប់ Offer SDP ពីឧបករណ៍ផ្ញើ' : '1. Paste Offer SDP from Sender'}
                  </label>
                  <textarea
                    rows={4}
                    value={offerInput}
                    onChange={(e) => setOfferInput(e.target.value)}
                    placeholder='{"type":"offer","sdp":"..."}'
                    className="w-full rounded-lg bg-[#090C12] border border-slate-700/80 p-3 text-xs font-mono text-cyan-300 placeholder:text-slate-600"
                  />
                  <button
                    type="button"
                    onClick={handleManualOffer}
                    className="w-full py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-[#090C12] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    {lang === 'km' ? 'បង្កើត Answer SDP' : 'Generate Answer SDP'}
                  </button>
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-medium text-slate-300 block">
                    {lang === 'km' ? '2. ចម្លង Answer SDP ផ្ញើទៅ Sender' : '2. Copy Answer SDP back to Sender'}
                  </label>
                  <textarea
                    rows={4}
                    readOnly
                    value={answerOutput}
                    placeholder={lang === 'km' ? 'Answer SDP នឹងបង្ហាញនៅទីនេះ...' : 'Answer SDP appears here...'}
                    className="w-full rounded-lg bg-[#090C12] border border-slate-700/80 p-3 text-xs font-mono text-emerald-300 placeholder:text-slate-600"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyToClipboard(answerOutput);
                      onToast(
                        ok
                          ? lang === 'km'
                            ? 'បានចម្លង Answer SDP'
                            : 'Answer SDP copied'
                          : lang === 'km'
                          ? 'គ្មានទិន្នន័យសម្រាប់ចម្លង'
                          : 'Nothing to copy',
                        ok ? 'success' : 'warning'
                      );
                    }}
                    className="w-full py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors cursor-pointer"
                  >
                    {lang === 'km' ? 'ចម្លង Answer SDP' : 'Copy Answer SDP'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Pairing Rail */}
        <aside className="lg:col-span-4 space-y-5">
          <div className="rounded-2xl bg-[#111722] border border-slate-800/90 p-6 space-y-5">
            {/* Quiet metadata row (no pills) */}
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>{t.pinLabel}</span>
              <span className="flex items-center gap-1.5 font-medium text-slate-300">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    mode === 'connected' || mode === 'mjpeg'
                      ? 'bg-emerald-400'
                      : wsConnected
                      ? 'bg-cyan-400'
                      : 'bg-amber-400'
                  }`}
                />
                {mode === 'connected' || mode === 'mjpeg'
                  ? t.connectedLabel
                  : mode === 'demo'
                  ? t.demoLabel
                  : t.waitingLabel}
              </span>
            </div>

            {/* Huge 10-foot readable PIN */}
            <div className="flex items-center justify-between gap-3">
              <div className="font-mono tabular-nums text-4xl font-bold tracking-[0.14em] text-white">
                {pin}
              </div>
              <button
                type="button"
                onClick={() => setPin(generatePin())}
                aria-label={t.refreshPin}
                title={t.refreshPin}
                className="p-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer shrink-0"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>

            {/* Real Offline QR Code */}
            <div className="flex flex-col items-center gap-3 py-4 rounded-xl bg-white">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR code for pairing PIN ${pin}`}
                  className="w-44 h-44"
                />
              ) : (
                <div className="w-44 h-44 flex items-center justify-center text-sm font-mono font-bold text-slate-900">
                  {pin}
                </div>
              )}
            </div>

            <p className="text-xs text-slate-400 leading-relaxed text-center">
              {baseOrigin
                ? t.scanHint
                : isAndroidApp && !localServerRunning
                ? lang === 'km'
                  ? 'សូមដំឡើង APK កំណែថ្មីពី GitHub ដើម្បីបើកម៉ាស៊ីនបម្រើ Wi-Fi (port 3000) សម្រាប់ស្កេន QR'
                  : 'Install the latest APK update from GitHub to enable the built-in Wi-Fi QR server'
                : lang === 'km'
                ? 'សូមភ្ជាប់ទៅ Wi-Fi ឬ Hotspot ដើម្បីបង្កើតតំណស្កេន QR'
                : 'Connect to Wi-Fi or a hotspot to generate a scannable QR URL'}
            </p>

            {/* Local LAN URL copy row */}
            <div className="pt-4 border-t border-slate-800 space-y-2">
              <div className="text-xs text-slate-400">{t.lanUrlLabel}</div>
              <div className="flex items-center gap-2">
                <div className="flex-1 truncate px-3 py-2 rounded-lg bg-[#090C12] border border-slate-800 font-mono text-xs text-cyan-300">
                  {baseOrigin || (lang === 'km' ? 'មិនទាន់មាន IP Wi-Fi' : 'No LAN URL active')}
                </div>
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  disabled={!baseOrigin}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-medium text-white transition-colors cursor-pointer shrink-0"
                >
                  {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{t.copyUrl}</span>
                </button>
              </div>
              <div className="pt-2">
                {editingName ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitDeviceName();
                        if (e.key === 'Escape') setEditingName(false);
                      }}
                      maxLength={40}
                      autoFocus
                      placeholder={lang === 'km' ? 'ឈ្មោះឧបករណ៍...' : 'Receiver name...'}
                      className="flex-1 rounded-lg bg-[#090C12] border border-cyan-500/60 px-3 py-1.5 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={commitDeviceName}
                      className="px-2.5 py-1.5 rounded-lg bg-cyan-500 text-[#090C12] text-xs font-semibold cursor-pointer"
                    >
                      {lang === 'km' ? 'រក្សាទុក' : 'Save'}
                    </button>
                  </div>
                ) : (
                  <div className="text-xs text-slate-400 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 min-w-0">
                      <DeviceIcon className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      <span className="truncate text-slate-200 font-medium">{deviceName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="shrink-0">
                        {wsConnected ? 'Wi-Fi Ready' : 'Offline P2P'}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftName(deviceName);
                        setEditingName(true);
                      }}
                      title={lang === 'km' ? 'ប្តូរឈ្មោះឧបករណ៍' : 'Rename device'}
                      className="inline-flex items-center gap-1 text-slate-400 hover:text-cyan-300 cursor-pointer shrink-0"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>{lang === 'km' ? 'ប្តូរឈ្មោះ' : 'Rename'}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Concise connection steps */}
          <div className="rounded-2xl bg-[#111722] border border-slate-800/90 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-white">
              {lang === 'km' ? 'របៀបភ្ជាប់ងាយៗ 3 ជំហាន' : '3 easy steps to mirror'}
            </h2>
            <ol className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
              <li className="flex gap-2.5">
                <span className="font-mono text-cyan-400 font-semibold shrink-0">01.</span>
                <span>
                  {lang === 'km'
                    ? 'ភ្ជាប់ទូរសព្ទ ថេប្លេត Android TV និងកុំព្យូទ័រ ទៅ Wi-Fi ឬ Hotspot តែមួយ។'
                    : 'Connect your phone, tablet, Android TV, and computer to the same Wi-Fi or hotspot.'}
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="font-mono text-cyan-400 font-semibold shrink-0">02.</span>
                <span>
                  {lang === 'km'
                    ? 'បើកកម្មវិធីនេះលើឧបករណ៍ណាដែលចង់ទទួល — វានឹងក្លាយជាឧបករណ៍ចាំទទួលភ្លាមៗ។'
                    : 'Open this app on the target device — it becomes a ready receiver automatically.'}
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="font-mono text-cyan-400 font-semibold shrink-0">03.</span>
                <span>
                  {lang === 'km'
                    ? 'ស្កេន QR ឬបើកផ្ទាំង "ផ្ញើចេញ" ពីឧបករណ៍មួយទៀត ដើម្បីចាប់ផ្តើមបញ្ចាំងភ្លាម។'
                    : 'Scan the QR code or open Cast on the sending device to start mirroring.'}
                </span>
              </li>
            </ol>
          </div>
        </aside>
      </div>
    </div>
  );
}
