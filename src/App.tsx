import { useCallback, useEffect, useState } from 'react';
import { Globe, MonitorDown, Smartphone, Tv } from 'lucide-react';
import { ReceiverView } from './components/ReceiverView';
import { SenderView } from './components/SenderView';
import { ApkBuilderView } from './components/ApkBuilderView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { useSignalingSocket, type SignalMessage } from './hooks/useSignalingSocket';
import { copy } from './i18n/copy';
import type { AppTab, Lang, NetworkInfo, ToastMessage } from './types/aircast';

export default function App() {
  const [tab, setTab] = useState<AppTab>('receiver');
  const [lang, setLang] = useState<Lang>('km');
  const [initialPin, setInitialPin] = useState('');
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [latestSignal, setLatestSignal] = useState<SignalMessage | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Parse URL params from scanned QR code (?mode=sender&pin=123-456)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const modeParam = params.get('mode');
    const pinParam = params.get('pin');
    if (modeParam === 'sender') setTab('sender');
    else if (modeParam === 'install') setTab('install');
    if (pinParam) setInitialPin(pinParam);
  }, []);

  // Load real local LAN IP addresses from Express backend (skip inside embedded offline APK)
  useEffect(() => {
    if (window.location.hostname === 'appassets.androidplatform.net') {
      return;
    }
    fetch('/api/network-info')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: NetworkInfo | null) => {
        if (data) setNetworkInfo(data);
      })
      .catch(() => {});
  }, []);

  const addToast = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'info') => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 3400);
    },
    []
  );

  const handleSignalMessage = useCallback((msg: SignalMessage) => {
    if (msg.type === 'rooms:list') return;
    setLatestSignal(msg);
  }, []);

  const { connected: wsConnected, rooms, send: sendSignal } =
    useSignalingSocket(handleSignalMessage);

  // Escape exits fullscreen cleanly on Android TV remote / keyboard
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const t = copy[lang];

  const navItems: Array<{
    id: AppTab;
    label: string;
    shortLabel: string;
    icon: typeof Tv;
  }> = [
    {
      id: 'receiver',
      label: t.navReceiver,
      shortLabel: lang === 'km' ? 'ទទួល' : 'Receive',
      icon: Tv,
    },
    {
      id: 'sender',
      label: t.navSender,
      shortLabel: lang === 'km' ? 'ផ្ញើ' : 'Cast',
      icon: Smartphone,
    },
    {
      id: 'install',
      label: t.navInstall,
      shortLabel: 'APK',
      icon: MonitorDown,
    },
  ];

  const toastToneClass: Record<ToastMessage['tone'], string> = {
    info: 'bg-[#111722] border-cyan-500/40 text-cyan-200',
    success: 'bg-[#0C1F1A] border-emerald-500/40 text-emerald-200',
    warning: 'bg-[#211A0B] border-amber-500/40 text-amber-200',
    error: 'bg-[#241016] border-rose-500/40 text-rose-200',
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Navigation Bar — clean 3-zone contract */}
      <header className="sticky top-0 z-30 bg-[#090C12]/95 backdrop-blur-md border-b border-slate-800/80 overflow-x-hidden">
        <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-3 sm:gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={() => setTab('receiver')}
            className="text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            AirCast
          </button>

          {/* Zone 2: Concise single-line navigation links (no clipping on mobile) */}
          <nav
            aria-label="Primary navigation"
            className="flex items-center h-full gap-4 sm:gap-7"
          >
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`relative h-full inline-flex items-center text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active ? 'text-white' : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  <span className="sm:hidden">{item.shortLabel}</span>
                  <span className="hidden sm:inline">{item.label}</span>
                  {active && (
                    <span className="absolute left-0 right-0 bottom-0 h-0.5 bg-cyan-400 rounded-full" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Primary action */}
          <div className="flex items-center shrink-0">
            <PWAInstallButton lang={lang} onOpenInstallGuide={() => setTab('install')} />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8">
        {tab === 'receiver' && (
          <ReceiverView
            lang={lang}
            networkInfo={networkInfo}
            wsConnected={wsConnected}
            sendSignal={sendSignal}
            latestSignal={latestSignal}
            onToast={addToast}
          />
        )}

        {tab === 'sender' && (
          <SenderView
            lang={lang}
            initialPin={initialPin}
            rooms={rooms}
            networkInfo={networkInfo}
            wsConnected={wsConnected}
            sendSignal={sendSignal}
            latestSignal={latestSignal}
            onToast={addToast}
          />
        )}

        {tab === 'install' && (
          <ApkBuilderView lang={lang} networkInfo={networkInfo} onToast={addToast} />
        )}
      </main>

      {/* Quiet Footer with Language Toggle */}
      <footer className="border-t border-slate-800/70 py-5 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span>AirCast TV Offline</span>
            <span aria-hidden="true">·</span>
            <span>Local Wi-Fi P2P &amp; Android TV Leanback</span>
          </div>
          <button
            type="button"
            onClick={() => setLang((prev) => (prev === 'km' ? 'en' : 'km'))}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 transition-colors cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{lang === 'km' ? 'English' : 'ភាសាខ្មែរ'}</span>
          </button>
        </div>
      </footer>

      {/* Toast Stack */}
      <div
        aria-live="polite"
        className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-full px-4 sm:px-0 pointer-events-none"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto rounded-xl border px-4 py-3 text-xs sm:text-sm font-medium shadow-xl backdrop-blur-md ${toastToneClass[toast.tone]}`}
          >
            {toast.text}
          </div>
        ))}
      </div>

      <OfflineIndicator lang={lang} />
    </div>
  );
}
