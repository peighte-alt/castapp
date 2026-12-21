import { useEffect, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  FileArchive,
  FileCode2,
  Info,
  Terminal,
  Tv,
} from 'lucide-react';
import { copy } from '../i18n/copy';
import { copyToClipboard } from '../utils/clipboard';
import type { AndroidProjectConfig, Lang, NetworkInfo } from '../types/aircast';

interface ApkBuilderViewProps {
  lang: Lang;
  networkInfo: NetworkInfo | null;
  onToast: (text: string, tone?: 'info' | 'success' | 'warning' | 'error') => void;
}

export function ApkBuilderView({ lang, networkInfo, onToast }: ApkBuilderViewProps) {
  const t = copy[lang];
  const [config, setConfig] = useState<AndroidProjectConfig>({
    appName: 'AirCast TV Offline',
    packageId: 'com.aircast.tv.offline',
    versionName: '1.0.0',
    versionCode: 1,
    serverUrl: networkInfo?.primaryOrigin || 'http://192.168.1.100:3000',
    launchMode: 'offline_embedded',
    orientation: 'sensorLandscape',
    autoStartOnBoot: false,
    keepScreenOn: true,
    allowCleartextLan: true,
    defaultReceiverMode: true,
  });

  const [manifestPreview, setManifestPreview] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [previewTab, setPreviewTab] = useState<'banner' | 'manifest'>('banner');

  useEffect(() => {
    if (networkInfo?.primaryOrigin && config.serverUrl === 'http://192.168.1.100:3000') {
      setConfig((prev) => ({ ...prev, serverUrl: networkInfo.primaryOrigin }));
    }
  }, [networkInfo, config.serverUrl]);

  // Fetch live AndroidManifest.xml preview from server
  useEffect(() => {
    const timer = window.setTimeout(() => {
      fetch('/api/android/manifest-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.manifest) setManifestPreview(data.manifest);
        })
        .catch(() => {});
    }, 220);

    return () => window.clearTimeout(timer);
  }, [config]);

  const handleDownloadZip = async () => {
    setDownloading(true);
    try {
      const res = await fetch('/api/download/android-tv-project', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      });
      if (!res.ok) throw new Error('ZIP export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const slug = config.packageId.replace(/[^a-z0-9]/gi, '-').toLowerCase() || 'aircast-tv';
      a.href = url;
      a.download = `${slug}-android-tv-apk-project.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onToast(
        lang === 'km'
          ? 'បានទាញយកគម្រោង Android TV APK (.ZIP) រួចរាល់!'
          : 'Android TV APK project ZIP downloaded!',
        'success'
      );
    } catch {
      onToast(
        lang === 'km'
          ? 'មិនអាចទាញយកកញ្ចប់គម្រោងបានទេ'
          : 'Failed to download APK project ZIP',
        'error'
      );
    } finally {
      setDownloading(false);
    }
  };

  const handleCopyText = async (id: string, text: string, msg: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedId(id);
      onToast(msg, 'success');
      window.setTimeout(() => setCopiedId(null), 1800);
    }
  };

  const adbCommand = `adb connect <TV-IP-ADDRESS>:5555\nadb install -r app/build/outputs/apk/debug/app-debug.apk`;

  return (
    <div className="space-y-6">
      {/* Header + Primary Export Actions */}
      <div className="rounded-2xl bg-[#111722] border border-slate-800/90 p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-2 max-w-2xl">
          <h1 className="text-xl sm:text-2xl font-semibold text-white tracking-tight text-balance">
            {t.installTitle}
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed">{t.installSubtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleDownloadZip}
            disabled={downloading}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-[#090C12] text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileArchive className="w-4 h-4" />
            <span>{downloading ? t.downloadingZip : t.downloadZipBtn}</span>
          </button>
          <a
            href="/api/download/standalone-html"
            download="AirCast-TV-Offline-Receiver.html"
            className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium border border-slate-700/80 transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>{t.downloadHtmlBtn}</span>
          </a>
        </div>
      </div>

      {/* Honest build capability note */}
      <div className="rounded-2xl bg-amber-500/8 border border-amber-500/25 p-5 flex items-start gap-3.5">
        <Info className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
        <div className="space-y-1 text-sm">
          <h2 className="font-semibold text-amber-200">{t.honestNoteTitle}</h2>
          <p className="text-slate-300 text-xs sm:text-sm leading-relaxed">{t.honestNoteBody}</p>
        </div>
      </div>

      {/* Customizer + Live Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form */}
        <div className="lg:col-span-6 rounded-2xl bg-[#111722] border border-slate-800/90 p-6 space-y-5">
          <h2 className="text-base font-semibold text-white">{t.customizerTitle}</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="apk-name" className="text-xs font-medium text-slate-300 block">
                {lang === 'km' ? 'ឈ្មោះកម្មវិធី (App Name)' : 'App Name'}
              </label>
              <input
                id="apk-name"
                type="text"
                value={config.appName}
                onChange={(e) => setConfig((c) => ({ ...c, appName: e.target.value }))}
                className="w-full rounded-lg bg-[#090C12] border border-slate-700/80 px-3.5 py-2.5 text-sm text-white"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="apk-version" className="text-xs font-medium text-slate-300 block">
                {lang === 'km' ? 'កំណែ (Version)' : 'Version Name'}
              </label>
              <input
                id="apk-version"
                type="text"
                value={config.versionName}
                onChange={(e) => setConfig((c) => ({ ...c, versionName: e.target.value }))}
                placeholder="1.0.0"
                className="w-full rounded-lg bg-[#090C12] border border-slate-700/80 px-3.5 py-2.5 text-sm font-mono text-white"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="apk-pkg" className="text-xs font-medium text-slate-300 block">
              Package ID (Android Application ID)
            </label>
            <input
              id="apk-pkg"
              type="text"
              value={config.packageId}
              onChange={(e) =>
                setConfig((c) => ({ ...c, packageId: e.target.value.toLowerCase() }))
              }
              placeholder="com.aircast.tv.offline"
              className="w-full rounded-lg bg-[#090C12] border border-slate-700/80 px-3.5 py-2.5 text-sm font-mono text-cyan-300"
            />
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-300">
              {lang === 'km' ? 'របៀបបើកដំណើរការលើ TV' : 'Startup Mode'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setConfig((c) => ({ ...c, launchMode: 'offline_embedded' }))}
                className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  config.launchMode === 'offline_embedded'
                    ? 'bg-cyan-500/12 border-cyan-500/50 text-white'
                    : 'bg-[#090C12] border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                <div className="text-sm font-medium">
                  {lang === 'km' ? 'Embedded Offline' : 'Embedded Offline'}
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  {lang === 'km'
                    ? 'ដាក់ឯកសារក្នុង APK ផ្ទាល់ មិនបាច់ Server'
                    : 'Bundled inside APK, works 100% offline'}
                </div>
              </button>
              <button
                type="button"
                onClick={() => setConfig((c) => ({ ...c, launchMode: 'lan_server' }))}
                className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  config.launchMode === 'lan_server'
                    ? 'bg-cyan-500/12 border-cyan-500/50 text-white'
                    : 'bg-[#090C12] border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                <div className="text-sm font-medium">
                  {lang === 'km' ? 'LAN Server URL' : 'LAN Server URL'}
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  {lang === 'km'
                    ? 'ភ្ជាប់ស្វ័យប្រវត្តិទៅម៉ាស៊ីនបម្រើ Wi-Fi'
                    : 'Connect to local Wi-Fi signaling host'}
                </div>
              </button>
            </div>
          </div>

          {config.launchMode === 'lan_server' && (
            <div className="space-y-1.5">
              <label htmlFor="apk-url" className="text-xs font-medium text-slate-300 block">
                {lang === 'km' ? 'អាសយដ្ឋាន LAN Server' : 'LAN Server URL'}
              </label>
              <input
                id="apk-url"
                type="url"
                value={config.serverUrl}
                onChange={(e) => setConfig((c) => ({ ...c, serverUrl: e.target.value }))}
                placeholder="http://192.168.1.100:3000"
                className="w-full rounded-lg bg-[#090C12] border border-slate-700/80 px-3.5 py-2.5 text-sm font-mono text-white"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="apk-orient" className="text-xs font-medium text-slate-300 block">
              {lang === 'km' ? 'ទិសដៅអេក្រង់' : 'Screen Orientation'}
            </label>
            <select
              id="apk-orient"
              value={config.orientation}
              onChange={(e) =>
                setConfig((c) => ({
                  ...c,
                  orientation: e.target.value as AndroidProjectConfig['orientation'],
                }))
              }
              className="w-full rounded-lg bg-[#090C12] border border-slate-700/80 px-3.5 py-2.5 text-sm text-white"
            >
              <option value="sensorLandscape">Landscape (Android TV Default)</option>
              <option value="landscape">Fixed Landscape</option>
              <option value="fullSensor">Auto Rotate (TV Box / Tablet)</option>
            </select>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-800">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-sm text-slate-200">
                {lang === 'km'
                  ? 'រក្សាអេក្រង់ TV ឱ្យភ្លឺរហូត (FLAG_KEEP_SCREEN_ON)'
                  : 'Keep TV screen awake (FLAG_KEEP_SCREEN_ON)'}
              </span>
              <input
                type="checkbox"
                checked={config.keepScreenOn}
                onChange={(e) => setConfig((c) => ({ ...c, keepScreenOn: e.target.checked }))}
                className="w-4 h-4 accent-cyan-400"
              />
            </label>
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-sm text-slate-200">
                {lang === 'km'
                  ? 'បើកកម្មវិធីស្វ័យប្រវត្តិពេលបើក TV (BootReceiver)'
                  : 'Auto-launch on Android TV boot (BootReceiver)'}
              </span>
              <input
                type="checkbox"
                checked={config.autoStartOnBoot}
                onChange={(e) => setConfig((c) => ({ ...c, autoStartOnBoot: e.target.checked }))}
                className="w-4 h-4 accent-cyan-400"
              />
            </label>
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-sm text-slate-200">
                {lang === 'km'
                  ? 'អនុញ្ញាត HTTP ក្នុង Wi-Fi (usesCleartextTraffic)'
                  : 'Allow local LAN HTTP (usesCleartextTraffic)'}
              </span>
              <input
                type="checkbox"
                checked={config.allowCleartextLan}
                onChange={(e) =>
                  setConfig((c) => ({ ...c, allowCleartextLan: e.target.checked }))
                }
                className="w-4 h-4 accent-cyan-400"
              />
            </label>
          </div>
        </div>

        {/* Live Preview Panel */}
        <div className="lg:col-span-6 rounded-2xl bg-[#111722] border border-slate-800/90 p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#090C12] border border-slate-800">
              <button
                type="button"
                onClick={() => setPreviewTab('banner')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  previewTab === 'banner'
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Tv className="w-3.5 h-3.5" />
                <span>{t.previewBanner}</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewTab('manifest')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  previewTab === 'manifest'
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>{t.previewManifest}</span>
              </button>
            </div>

            {previewTab === 'manifest' && (
              <button
                type="button"
                onClick={() =>
                  handleCopyText(
                    'manifest',
                    manifestPreview,
                    lang === 'km' ? 'បានចម្លង AndroidManifest.xml' : 'Copied AndroidManifest.xml'
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 cursor-pointer"
              >
                {copiedId === 'manifest' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{lang === 'km' ? 'ចម្លង' : 'Copy'}</span>
              </button>
            )}
          </div>

          {previewTab === 'banner' ? (
            <div className="space-y-4">
              {/* Mock Android TV Home Row showing exact 320x180 banner proportion */}
              <div className="rounded-xl bg-[#06080D] border border-slate-800 p-6 space-y-4">
                <div className="text-xs text-slate-500">
                  {lang === 'km'
                    ? 'រូបរាងលើអេក្រង់ដើម Android TV (Leanback Launcher)'
                    : 'Android TV Home Screen appearance (Leanback Launcher)'}
                </div>
                <div className="flex items-center gap-4">
                  <div className="w-64 aspect-[16/9] rounded-xl overflow-hidden border-2 border-cyan-400/80 shadow-lg bg-gradient-to-br from-[#090C12] via-[#0F1B2E] to-[#0A1320] flex flex-col items-center justify-center relative shrink-0">
                    <div className="absolute top-0 left-0 right-0 h-1 bg-cyan-400" />
                    <Tv className="w-10 h-10 text-white mb-2" />
                    <div className="text-sm font-semibold text-white tracking-tight truncate max-w-[85%]">
                      {config.appName}
                    </div>
                  </div>
                  <div className="hidden sm:block w-36 aspect-[16/9] rounded-xl bg-slate-900/70 border border-slate-800/80 opacity-45 shrink-0" />
                </div>
                <div className="text-xs font-mono text-slate-400 flex flex-wrap items-center gap-x-2">
                  <span>{config.packageId}</span>
                  <span aria-hidden="true">·</span>
                  <span>v{config.versionName}</span>
                  <span aria-hidden="true">·</span>
                  <span>minSdk 21</span>
                  <span aria-hidden="true">·</span>
                  <span>targetSdk 34</span>
                </div>
              </div>

              {/* Included project files list */}
              <div className="space-y-2 text-xs text-slate-300">
                <div className="font-medium text-slate-200 flex items-center gap-1.5">
                  <FileCode2 className="w-4 h-4 text-cyan-400" />
                  <span>{lang === 'km' ? 'ឯកសារសំខាន់ៗក្នុង ZIP' : 'Included in ZIP package'}</span>
                </div>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 font-mono text-slate-400">
                  <li>app/src/main/AndroidManifest.xml</li>
                  <li>app/src/main/java/.../MainActivity.kt</li>
                  <li>app/src/main/res/drawable/tv_banner.xml</li>
                  <li>app/src/main/assets/www/index.html</li>
                  <li>.github/workflows/build-apk.yml</li>
                  <li>build-apk.sh / build-apk.bat</li>
                  <li>build.gradle.kts / settings.gradle.kts</li>
                  <li>README-KH.md</li>
                </ul>
              </div>
            </div>
          ) : (
            <pre className="rounded-xl bg-[#090C12] border border-slate-800 p-4 text-xs font-mono text-cyan-200 overflow-x-auto max-h-96 leading-relaxed">
              {manifestPreview || 'Loading manifest preview...'}
            </pre>
          )}
        </div>
      </div>

      {/* 3 Installation Methods */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="rounded-2xl bg-[#111722] border border-slate-800/90 p-5 space-y-2.5">
          <div className="font-mono text-xs text-cyan-400 font-semibold">01.</div>
          <h3 className="text-sm font-semibold text-white">{t.githubMethodTitle}</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            {lang === 'km'
              ? 'Upload ថត ZIP ទៅ GitHub Repository ថ្មី → ចូលផ្ទាំង Actions → ចុច "Build Android TV APK" រួចទាញយក app-debug.apk ដោយស្វ័យប្រវត្តិក្នុង 2–3 នាទី។'
              : 'Upload the unzipped project to a new GitHub repo, open the Actions tab, run "Build Android TV APK", and download app-debug.apk in 2–3 minutes.'}
          </p>
        </div>

        <div className="rounded-2xl bg-[#111722] border border-slate-800/90 p-5 space-y-2.5">
          <div className="font-mono text-xs text-cyan-400 font-semibold">02.</div>
          <h3 className="text-sm font-semibold text-white">{t.studioMethodTitle}</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            {lang === 'km'
              ? 'បើកថតគម្រោងក្នុង Android Studio → រង់ចាំ Gradle Sync → ចុច Build → Build APK(s)។ ឯកសារ APK នឹងនៅក្នុង app/build/outputs/apk/debug/។'
              : 'Open the unzipped folder in Android Studio, let Gradle sync, and choose Build → Build APK(s). Your APK appears in app/build/outputs/apk/debug/.'}
          </p>
        </div>

        <div className="rounded-2xl bg-[#111722] border border-slate-800/90 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs text-cyan-400 font-semibold">03.</span>
            <button
              type="button"
              onClick={() =>
                handleCopyText(
                  'adb',
                  adbCommand,
                  lang === 'km' ? 'បានចម្លងពាក្យបញ្ជា ADB' : 'Copied ADB commands'
                )
              }
              className="inline-flex items-center gap-1 text-xs text-cyan-300 hover:text-cyan-200 cursor-pointer"
            >
              {copiedId === 'adb' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Terminal className="w-3.5 h-3.5" />
              )}
              <span>{lang === 'km' ? 'ចម្លង ADB' : 'Copy ADB'}</span>
            </button>
          </div>
          <h3 className="text-sm font-semibold text-white">{t.sideloadMethodTitle}</h3>
          <pre className="rounded-lg bg-[#090C12] border border-slate-800 p-2.5 text-[11px] font-mono text-emerald-300 overflow-x-auto">
            {adbCommand}
          </pre>
        </div>
      </div>
    </div>
  );
}
