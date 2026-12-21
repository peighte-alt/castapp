import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Cable,
  Cast,
  Laptop,
  Monitor,
  Smartphone,
  Square,
  Tablet,
  Tv,
  X,
} from 'lucide-react';
import { copy } from '../i18n/copy';
import { copyToClipboard, formatPinInput } from '../utils/clipboard';
import type { ActiveRoom, DeviceType, Lang, NetworkInfo, QualityPreset } from '../types/aircast';
import type { SignalMessage } from '../hooks/useSignalingSocket';

interface SenderViewProps {
  lang: Lang;
  initialPin: string;
  rooms: ActiveRoom[];
  networkInfo: NetworkInfo | null;
  wsConnected: boolean;
  sendSignal: (payload: Record<string, unknown>) => boolean;
  latestSignal: SignalMessage | null;
  onToast: (text: string, tone?: 'info' | 'success' | 'warning' | 'error') => void;
}

const RTC_CONFIG: RTCConfiguration = { iceServers: [] };

export function SenderView({
  lang,
  initialPin,
  rooms,
  networkInfo,
  wsConnected,
  sendSignal,
  latestSignal,
  onToast,
}: SenderViewProps) {
  const t = copy[lang];
  const canNativeCast =
    typeof window !== 'undefined' &&
    typeof window.AndroidTVBridge?.startNativeScreenCast === 'function';
  const defaultServerUrl =
    typeof window !== 'undefined' &&
    window.location.hostname !== '127.0.0.1' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== 'appassets.androidplatform.net'
      ? window.location.origin
      : networkInfo?.primaryOrigin && !networkInfo.primaryOrigin.includes('127.0.0.1')
      ? ''
      : '';

  const [targetPin, setTargetPin] = useState(initialPin);
  const [targetServerUrl, setTargetServerUrl] = useState(defaultServerUrl);
  const [deviceType, setDeviceType] = useState<DeviceType>(canNativeCast ? 'phone' : 'computer');
  const [quality, setQuality] = useState<QualityPreset>('fast');
  const [capturing, setCapturing] = useState(false);
  const [nativeCasting, setNativeCasting] = useState<boolean>(() =>
    typeof window !== 'undefined' &&
    typeof window.AndroidTVBridge?.isNativeScreenCasting === 'function'
      ? window.AndroidTVBridge.isNativeScreenCasting()
      : false
  );
  const [castingState, setCastingState] = useState<'idle' | 'connecting' | 'connected'>('idle');
  const [connectedTvName, setConnectedTvName] = useState('');
  const [showManualSdp, setShowManualSdp] = useState(false);
  const [txOffer, setTxOffer] = useState('');
  const [txAnswer, setTxAnswer] = useState('');

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);

  const supportsDisplayMedia =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);

  useEffect(() => {
    if (initialPin) setTargetPin(initialPin);
  }, [initialPin]);

  useEffect(() => {
    if (!canNativeCast) return;
    const onNativeState = (event: Event) => {
      const custom = event as CustomEvent<{ state?: string; message?: string; pin?: string; target?: string }>;
      const state = custom.detail?.state || 'idle';
      if (state === 'active') {
        setNativeCasting(true);
        setCastingState('connected');
        setConnectedTvName(custom.detail?.pin ? `PIN ${custom.detail.pin}` : 'Wi-Fi Receiver');
        onToast(
          lang === 'km' ? 'កំពុងបញ្ចាំងអេក្រង់ទូរសព្ទផ្ទាល់' : 'Live phone screen casting started',
          'success'
        );
      } else if (state === 'error') {
        setNativeCasting(false);
        setCastingState('idle');
        setConnectedTvName('');
        onToast(
          custom.detail?.message || (lang === 'km' ? 'មិនអាចចាប់អេក្រង់បានទេ' : 'Screen capture failed'),
          'error'
        );
      } else {
        setNativeCasting(false);
        setCastingState('idle');
        setConnectedTvName('');
      }
    };
    window.addEventListener('aircast:native-cast-state', onNativeState);
    return () => window.removeEventListener('aircast:native-cast-state', onNativeState);
  }, [canNativeCast, lang, onToast]);

  const stopAll = useCallback(() => {
    if (canNativeCast && window.AndroidTVBridge?.stopNativeScreenCast) {
      window.AndroidTVBridge.stopNativeScreenCast();
      setNativeCasting(false);
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }
    setCapturing(false);
    setCastingState('idle');
    setConnectedTvName('');
    sendSignal({ type: 'room:leave' });
  }, [canNativeCast, sendSignal]);

  const startNativeCast = (pinOverride?: string) => {
    const pinToUse = formatPinInput(pinOverride || targetPin);
    if (pinToUse.length !== 7) {
      onToast(
        lang === 'km' ? 'សូមបញ្ចូលលេខកូដ PIN 6 ខ្ទង់របស់ឧបករណ៍ទទួល' : 'Enter a valid 6-digit receiver PIN',
        'warning'
      );
      return;
    }
    const rawUrl = targetServerUrl.trim();
    if (!rawUrl) {
      onToast(
        lang === 'km'
          ? 'សូមបញ្ចូល IP របស់ឧបករណ៍ទទួល (ឧ. 192.168.1.7:3000)'
          : 'Enter the receiver Wi-Fi address (e.g. 192.168.1.7:3000)',
        'warning'
      );
      return;
    }
    const normalizedUrl = /^https?:\/\//i.test(rawUrl)
      ? rawUrl.replace(/\/+$/, '')
      : `http://${rawUrl.replace(/\/+$/, '')}`;
    setTargetPin(pinToUse);
    setTargetServerUrl(normalizedUrl);
    setCastingState('connecting');
    const senderLabel =
      window.AndroidTVBridge?.getDeviceName?.() ||
      (deviceType === 'phone' ? 'Phone' : deviceType === 'tablet' ? 'Tablet' : 'Computer');
    window.AndroidTVBridge?.startNativeScreenCast?.(normalizedUrl, pinToUse, senderLabel, quality);
  };

  const getConstraints = (): MediaStreamConstraints => {
    if (quality === 'hd') {
      return {
        video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
        audio: true,
      };
    }
    if (quality === 'saver') {
      return {
        video: { width: { ideal: 854 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
        audio: true,
      };
    }
    return {
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } },
      audio: true,
    };
  };

  const startCapture = async (): Promise<MediaStream | null> => {
    if (canNativeCast) {
      startNativeCast();
      return null;
    }
    if (!supportsDisplayMedia) {
      return null;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia(getConstraints());
      streamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
      setCapturing(true);
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          stopAll();
        };
      }
      onToast(
        lang === 'km' ? 'បានចាប់អេក្រង់ជោគជ័យ' : 'Screen capture started',
        'success'
      );
      return stream;
    } catch {
      onToast(
        lang === 'km' ? 'បានបោះបង់ការចាប់អេក្រង់' : 'Screen capture canceled or denied',
        'error'
      );
      return null;
    }
  };

  const castToTv = async (pinOverride?: string) => {
    if (canNativeCast) {
      startNativeCast(pinOverride);
      return;
    }
    const pinToUse = formatPinInput(pinOverride || targetPin);
    if (pinToUse.length !== 7) {
      onToast(
        lang === 'km' ? 'សូមបញ្ចូលលេខកូដ PIN 6 ខ្ទង់' : 'Enter a valid 6-digit TV PIN',
        'warning'
      );
      return;
    }
    setTargetPin(pinToUse);

    let stream = streamRef.current;
    if (!stream) {
      stream = await startCapture();
      if (!stream) return;
    }

    if (!wsConnected) {
      setShowManualSdp(true);
      onToast(
        lang === 'km'
          ? 'មិនមាន LAN Signaling ទេ — សូមប្រើ Manual WebRTC SDP ខាងក្រោម'
          : 'No LAN signaling connection — use Manual WebRTC SDP below',
        'warning'
      );
      return;
    }

    setCastingState('connecting');
    const senderLabel =
      deviceType === 'phone' ? 'Phone' : deviceType === 'tablet' ? 'Tablet' : 'Computer';
    sendSignal({ type: 'room:join', pin: pinToUse, name: senderLabel });
  };

  // Handle WebSocket signaling responses for Sender mode
  useEffect(() => {
    if (!latestSignal) return;

    if (latestSignal.type === 'room:not-found') {
      setCastingState('idle');
      onToast(
        lang === 'km'
          ? `រកមិនឃើញ TV លេខកូដ ${latestSignal.pin || targetPin} ទេ`
          : `No TV receiver found with PIN ${latestSignal.pin || targetPin}`,
        'error'
      );
      return;
    }

    if (latestSignal.type === 'room:joined') {
      const stream = streamRef.current;
      if (!stream) return;
      const receiverName = latestSignal.receiverName || 'Android TV';
      setConnectedTvName(receiverName);

      (async () => {
        try {
          if (pcRef.current) pcRef.current.close();
          const pc = new RTCPeerConnection(RTC_CONFIG);
          pcRef.current = pc;

          stream.getTracks().forEach((track) => pc.addTrack(track, stream));

          pc.onicecandidate = (event) => {
            if (event.candidate) {
              sendSignal({ type: 'signal:ice', payload: event.candidate.toJSON() });
            }
          };

          pc.onconnectionstatechange = () => {
            if (pc.connectionState === 'connected') {
              setCastingState('connected');
              onToast(
                lang === 'km'
                  ? `កំពុងផ្ញើអេក្រង់ទៅ ${receiverName}`
                  : `Casting live to ${receiverName}`,
                'success'
              );
            } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
              setCastingState('idle');
            }
          };

          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          const senderLabel =
            deviceType === 'phone' ? 'Phone' : deviceType === 'tablet' ? 'Tablet' : 'Computer';
          sendSignal({
            type: 'signal:offer',
            senderName: senderLabel,
            payload: pc.localDescription,
          });
        } catch {
          setCastingState('idle');
          onToast(
            lang === 'km' ? 'បរាជ័យក្នុងការបង្កើត WebRTC Offer' : 'Failed to create WebRTC offer',
            'error'
          );
        }
      })();
      return;
    }

    if (latestSignal.type === 'signal:answer' && latestSignal.payload && pcRef.current) {
      pcRef.current
        .setRemoteDescription(
          new RTCSessionDescription(latestSignal.payload as RTCSessionDescriptionInit)
        )
        .catch(() => {});
      return;
    }

    if (latestSignal.type === 'signal:ice' && latestSignal.payload && pcRef.current) {
      pcRef.current
        .addIceCandidate(new RTCIceCandidate(latestSignal.payload as RTCIceCandidateInit))
        .catch(() => {});
      return;
    }

    if (latestSignal.type === 'peer:left' && latestSignal.role === 'receiver') {
      setCastingState('idle');
      setConnectedTvName('');
      onToast(
        lang === 'km' ? 'TV បានផ្តាច់ការតភ្ជាប់' : 'TV receiver disconnected',
        'warning'
      );
    }
  }, [latestSignal, deviceType, lang, onToast, sendSignal, targetPin]);

  // Manual SDP Offer generator
  const createManualOffer = async () => {
    const stream = streamRef.current || (await startCapture());
    if (!stream) return;

    if (pcRef.current) pcRef.current.close();
    const pc = new RTCPeerConnection(RTC_CONFIG);
    pcRef.current = pc;
    stream.getTracks().forEach((track) => pc.addTrack(track, stream));

    pc.onicecandidate = (event) => {
      if (!event.candidate && pc.localDescription) {
        setTxOffer(JSON.stringify(pc.localDescription));
        onToast(
          lang === 'km' ? 'បានបង្កើត Offer SDP' : 'Offer SDP generated',
          'success'
        );
      }
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
  };

  const applyManualAnswer = async () => {
    if (!txAnswer.trim() || !pcRef.current) {
      onToast(
        lang === 'km' ? 'សូមបិទភ្ជាប់ Answer SDP ត្រឹមត្រូវ' : 'Paste a valid Answer SDP',
        'warning'
      );
      return;
    }
    try {
      const answer = JSON.parse(txAnswer.trim()) as RTCSessionDescriptionInit;
      await pcRef.current.setRemoteDescription(new RTCSessionDescription(answer));
      setCastingState('connected');
      setConnectedTvName('Manual P2P TV');
      onToast(
        lang === 'km' ? 'បានតភ្ជាប់ P2P ជោគជ័យ' : 'Connected peer-to-peer',
        'success'
      );
    } catch {
      onToast(
        lang === 'km' ? 'ទម្រង់ Answer SDP មិនត្រឹមត្រូវ' : 'Invalid Answer SDP JSON',
        'error'
      );
    }
  };

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
      pcRef.current?.close();
    };
  }, []);

  const deviceOptions: Array<{ id: DeviceType; label: string; icon: typeof Laptop }> = [
    { id: 'computer', label: 'Computer', icon: Laptop },
    { id: 'phone', label: lang === 'km' ? 'ទូរសព្ទ' : 'Phone', icon: Smartphone },
    { id: 'tablet', label: 'Tablet', icon: Tablet },
  ];

  const qualityOptions: Array<{ id: QualityPreset; title: string; meta: string }> = [
    {
      id: 'fast',
      title: lang === 'km' ? 'ល្បឿនលឿន (Low Latency)' : 'Ultra Low Latency',
      meta: '720p · 60fps',
    },
    {
      id: 'hd',
      title: lang === 'km' ? 'កម្រិតច្បាស់ HD' : 'High Definition',
      meta: '1080p · 30fps',
    },
    {
      id: 'saver',
      title: lang === 'km' ? 'សន្សំ Wi-Fi' : 'Bandwidth Saver',
      meta: '480p · 30fps',
    },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left controls */}
      <div className="lg:col-span-5 space-y-5">
        <div className="rounded-2xl bg-[#111722] border border-slate-800/90 p-6 space-y-5">
          <div>
            <h1 className="text-xl font-semibold text-white tracking-tight">{t.senderTitle}</h1>
            <p className="text-sm text-slate-400 mt-1">{t.senderSubtitle}</p>
          </div>

          {/* Active TV discovery on LAN */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-300">{t.discoveredTvs}</div>
            {rooms.length === 0 ? (
              <div className="rounded-xl bg-[#090C12] border border-slate-800 p-3.5 text-xs text-slate-400 leading-relaxed">
                {t.noDiscoveredTvs}
              </div>
            ) : (
              <div className="space-y-2">
                {rooms.map((room) => {
                  const RoomIcon =
                    room.deviceType === 'phone'
                      ? Smartphone
                      : room.deviceType === 'tablet'
                      ? Tablet
                      : room.deviceType === 'computer'
                      ? Laptop
                      : Tv;
                  const kindTag =
                    room.deviceType === 'phone'
                      ? lang === 'km'
                        ? 'ទូរសព្ទ'
                        : 'Phone'
                      : room.deviceType === 'tablet'
                      ? 'Tablet'
                      : room.deviceType === 'computer'
                      ? lang === 'km'
                        ? 'កុំព្យូទ័រ'
                        : 'Computer'
                      : 'Android TV';
                  return (
                    <button
                      key={room.pin}
                      type="button"
                      onClick={() => setTargetPin(room.pin)}
                      className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl border text-left transition-colors cursor-pointer ${
                        targetPin === room.pin
                          ? 'bg-cyan-500/10 border-cyan-500/50 text-white'
                          : 'bg-[#090C12] border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <RoomIcon className="w-4 h-4 text-cyan-400 shrink-0" />
                        <span className="truncate text-sm font-medium">{room.name}</span>
                        <span className="text-xs text-slate-500 shrink-0">· {kindTag}</span>
                      </span>
                      <span className="font-mono tabular-nums text-xs text-cyan-300 shrink-0 ml-2">
                        {room.pin}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Receiver Wi-Fi address for native APK screen casting */}
          {canNativeCast && (
            <div className="space-y-2">
              <label htmlFor="receiver-url-input" className="text-xs font-medium text-slate-300 block">
                {lang === 'km' ? 'អាសយដ្ឋាន Wi-Fi របស់ឧបករណ៍ទទួល' : 'Receiver Wi-Fi Address'}
              </label>
              <input
                id="receiver-url-input"
                type="text"
                inputMode="url"
                value={targetServerUrl}
                onChange={(e) => setTargetServerUrl(e.target.value)}
                placeholder="192.168.1.7:3000"
                className="w-full rounded-xl bg-[#090C12] border border-slate-700/80 px-4 py-3 font-mono text-sm text-cyan-300 placeholder:text-slate-600"
              />
            </div>
          )}

          {/* PIN input */}
          <div className="space-y-2">
            <label htmlFor="pin-input" className="text-xs font-medium text-slate-300 block">
              {t.enterPinLabel}
            </label>
            <input
              id="pin-input"
              type="text"
              inputMode="numeric"
              value={targetPin}
              onChange={(e) => setTargetPin(formatPinInput(e.target.value))}
              placeholder="123-456"
              className="w-full rounded-xl bg-[#090C12] border border-slate-700/80 px-4 py-3 font-mono tabular-nums text-xl tracking-[0.18em] text-white placeholder:text-slate-600"
            />
          </div>

          {/* Device selector */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-300">{t.deviceTypeLabel}</div>
            <div className="grid grid-cols-3 gap-2">
              {deviceOptions.map((opt) => {
                const Icon = opt.icon;
                const active = deviceType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDeviceType(opt.id)}
                    className={`flex flex-col items-center gap-1.5 py-3 px-2 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-cyan-500/15 border-cyan-500/60 text-white'
                        : 'bg-[#090C12] border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${active ? 'text-cyan-400' : ''}`} />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quality preset */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-300">{t.qualityLabel}</div>
            <div className="space-y-2">
              {qualityOptions.map((opt) => (
                <label
                  key={opt.id}
                  className={`flex items-center justify-between px-3.5 py-3 rounded-xl border cursor-pointer transition-colors ${
                    quality === opt.id
                      ? 'bg-cyan-500/10 border-cyan-500/50 text-white'
                      : 'bg-[#090C12] border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <input
                      type="radio"
                      name="qualityPreset"
                      value={opt.id}
                      checked={quality === opt.id}
                      onChange={() => setQuality(opt.id)}
                      className="accent-cyan-400"
                    />
                    <span className="text-sm font-medium">{opt.title}</span>
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-400">{opt.meta}</span>
                </label>
              ))}
            </div>
          </div>

          {!canNativeCast && !supportsDisplayMedia && (
            <div className="space-y-3 rounded-xl bg-amber-500/10 border border-amber-500/30 p-3.5 text-xs text-amber-200 leading-relaxed">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>{t.mobileUnsupported}</span>
              </div>
              {typeof window !== 'undefined' && window.AndroidTVBridge?.openSystemCastSettings && (
                <button
                  type="button"
                  onClick={() => window.AndroidTVBridge?.openSystemCastSettings?.()}
                  className="w-full py-2.5 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#090C12] font-semibold transition-colors cursor-pointer"
                >
                  {lang === 'km'
                    ? 'បើកមុខងារ Cast / Smart View របស់ទូរសព្ទ'
                    : 'Open Phone Cast / Smart View Settings'}
                </button>
              )}
            </div>
          )}

          {/* Action buttons */}
          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            {!capturing && !nativeCasting ? (
              <button
                type="button"
                onClick={() => (canNativeCast || targetPin.length === 7 ? castToTv() : startCapture())}
                className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-[#090C12] text-sm font-semibold transition-colors cursor-pointer"
              >
                <Cast className="w-4 h-4" />
                <span>{canNativeCast || targetPin.length === 7 ? t.castNowBtn : t.startShareBtn}</span>
              </button>
            ) : (
              <>
                {!nativeCasting && (
                  <button
                    type="button"
                    onClick={() => castToTv()}
                    className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-[#090C12] text-sm font-semibold transition-colors cursor-pointer"
                  >
                    <Cast className="w-4 h-4" />
                    <span>{castingState === 'connected' ? connectedTvName : t.castNowBtn}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={stopAll}
                  className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-sm font-semibold transition-colors cursor-pointer"
                >
                  <Square className="w-4 h-4" />
                  <span>{t.stopShareBtn}</span>
                </button>
              </>
            )}
          </div>

          {canNativeCast && window.AndroidTVBridge?.openSystemCastSettings && (
            <button
              type="button"
              onClick={() => window.AndroidTVBridge?.openSystemCastSettings?.()}
              className="w-full py-2.5 px-3 rounded-xl bg-slate-800/80 hover:bg-slate-700 border border-slate-700/70 text-xs font-medium text-slate-300 transition-colors cursor-pointer"
            >
              {lang === 'km'
                ? 'ឬបើក Cast / Smart View របស់ទូរសព្ទ'
                : 'Or open Phone Cast / Smart View'}
            </button>
          )}
        </div>
      </div>

      {/* Right preview + manual fallback */}
      <div className="lg:col-span-7 space-y-5">
        <div className="rounded-2xl bg-[#111722] border border-slate-800/90 p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Monitor className="w-4 h-4 text-cyan-400" />
              <span>{t.localPreviewTitle}</span>
            </div>
            <span className="text-xs text-slate-400">
              {nativeCasting || castingState === 'connected'
                ? `${t.connectedLabel}${connectedTvName ? ` · ${connectedTvName}` : ''}`
                : castingState === 'connecting'
                ? lang === 'km'
                  ? 'កំពុងភ្ជាប់...'
                  : 'Connecting...'
                : capturing
                ? lang === 'km'
                  ? 'កំពុងចាប់អេក្រង់'
                  : 'Capturing'
                : lang === 'km'
                ? 'មិនទាន់ចាប់ផ្តើម'
                : 'Idle'}
            </span>
          </div>
          <div className="relative w-full aspect-video rounded-xl bg-[#06080D] border border-slate-800 overflow-hidden flex items-center justify-center">
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className={`w-full h-full object-contain ${capturing ? 'block' : 'hidden'}`}
            />
            {!capturing && nativeCasting && (
              <div className="text-center px-6 space-y-2">
                <div className="w-3 h-3 rounded-full bg-emerald-400 animate-pulse mx-auto" />
                <p className="text-sm font-semibold text-white">
                  {lang === 'km'
                    ? 'កំពុងបញ្ចាំងអេក្រង់ទូរសព្ទផ្ទាល់'
                    : 'Live phone screen mirroring active'}
                </p>
                <p className="text-xs font-mono text-cyan-300">
                  {targetServerUrl} · {targetPin}
                </p>
                <p className="text-xs text-slate-400 max-w-xs mx-auto">
                  {lang === 'km'
                    ? 'អ្នកអាចចាកចេញទៅកម្មវិធីផ្សេងបាន ហើយចុច Stop ក្នុង Notification ពេលចង់បញ្ឈប់។'
                    : 'You can switch to other apps — tap Stop in the notification bar anytime.'}
                </p>
              </div>
            )}
            {!capturing && !nativeCasting && (
              <div className="text-center px-6">
                <Monitor className="w-9 h-9 text-slate-700 mx-auto mb-2.5" />
                <p className="text-sm text-slate-400 max-w-sm">
                  {canNativeCast
                    ? lang === 'km'
                      ? 'បញ្ចូលអាសយដ្ឋាន Wi-Fi + PIN របស់ឧបករណ៍ទទួល រួចចុច "ភ្ជាប់ & បញ្ចាំងភ្លាម"'
                      : 'Enter the receiver Wi-Fi address and PIN, then tap Connect & Cast'
                    : t.localPreviewHint}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Toggle manual SDP */}
        <div className="rounded-2xl bg-[#111722] border border-slate-800/90 p-5 space-y-4">
          <button
            type="button"
            onClick={() => setShowManualSdp((v) => !v)}
            className="w-full flex items-center justify-between text-left cursor-pointer"
          >
            <span className="flex items-center gap-2 text-sm font-semibold text-white">
              <Cable className="w-4 h-4 text-cyan-400" />
              <span>{t.manualSdpBtn}</span>
            </span>
            {showManualSdp ? (
              <X className="w-4 h-4 text-slate-400" />
            ) : (
              <span className="text-xs text-slate-400">
                {lang === 'km' ? 'បើក / បិទ' : 'Expand'}
              </span>
            )}
          </button>

          {showManualSdp && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-800">
              <div className="space-y-2">
                <label className="text-xs font-medium text-slate-300 block">
                  {lang === 'km' ? '1. Offer SDP (ផ្ញើទៅ TV)' : '1. Offer SDP (Send to TV)'}
                </label>
                <textarea
                  rows={4}
                  readOnly
                  value={txOffer}
                  placeholder={lang === 'km' ? 'ចុច "បង្កើត Offer"...' : 'Click "Create Offer"...'}
                  className="w-full rounded-lg bg-[#090C12] border border-slate-700/80 p-3 text-xs font-mono text-cyan-300"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={createManualOffer}
                    className="flex-1 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white cursor-pointer"
                  >
                    {lang === 'km' ? 'បង្កើត Offer' : 'Create Offer'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyToClipboard(txOffer);
                      onToast(
                        ok
                          ? lang === 'km'
                            ? 'បានចម្លង Offer SDP'
                            : 'Offer SDP copied'
                          : lang === 'km'
                          ? 'គ្មានទិន្នន័យ'
                          : 'Nothing to copy',
                        ok ? 'success' : 'warning'
                      );
                    }}
                    className="flex-1 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 cursor-pointer"
                  >
                    {lang === 'km' ? 'ចម្លង' : 'Copy'}
                  </button>
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-xs font-medium text-slate-300 block">
                  {lang === 'km' ? '2. បិទភ្ជាប់ Answer SDP ពី TV' : '2. Paste Answer SDP from TV'}
                </label>
                <textarea
                  rows={4}
                  value={txAnswer}
                  onChange={(e) => setTxAnswer(e.target.value)}
                  placeholder='{"type":"answer","sdp":"..."}'
                  className="w-full rounded-lg bg-[#090C12] border border-slate-700/80 p-3 text-xs font-mono text-emerald-300"
                />
                <button
                  type="button"
                  onClick={applyManualAnswer}
                  className="w-full py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-[#090C12] text-xs font-semibold cursor-pointer"
                >
                  {lang === 'km' ? 'តភ្ជាប់ទៅ TV' : 'Connect to TV'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
