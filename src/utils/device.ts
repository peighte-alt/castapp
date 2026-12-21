export type ReceiverDeviceKind = 'tv' | 'tablet' | 'phone' | 'computer';

const STORAGE_KEY = 'aircast_receiver_name';

export function detectDeviceKind(): ReceiverDeviceKind {
  if (typeof window === 'undefined') return 'computer';

  if (window.AndroidTVBridge?.isAndroidTV) {
    try {
      if (window.AndroidTVBridge.isAndroidTV()) return 'tv';
    } catch {
      // ignore bridge error
    }
  }

  const ua = navigator.userAgent || '';
  if (/AndroidTV|GoogleTV|SMART-TV|SmartTV|BRAVIA|MiBOX|SHIELD|AFT[A-Z0-9]|CrKey|\bTV\b/i.test(ua)) {
    return 'tv';
  }

  const isIPad =
    /iPad/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIPad) return 'tablet';

  if (/Android/i.test(ua)) {
    return /Mobile/i.test(ua) ? 'phone' : 'tablet';
  }

  if (/iPhone|iPod|Windows Phone/i.test(ua)) {
    return 'phone';
  }

  return 'computer';
}

export function getDefaultDeviceName(kind: ReceiverDeviceKind): string {
  if (typeof window !== 'undefined' && window.AndroidTVBridge?.getDeviceName) {
    try {
      const nativeName = window.AndroidTVBridge.getDeviceName();
      if (nativeName && nativeName.trim()) {
        return nativeName.trim().slice(0, 40);
      }
    } catch {
      // ignore
    }
  }

  switch (kind) {
    case 'tv':
      return 'Android TV Receiver';
    case 'tablet':
      return 'Tablet Receiver';
    case 'phone':
      return 'Phone Receiver';
    default:
      return 'Computer Receiver';
  }
}

export function loadSavedReceiverName(kind: ReceiverDeviceKind): string {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved && saved.trim()) return saved.trim().slice(0, 40);
    } catch {
      // ignore storage errors
    }
  }
  return getDefaultDeviceName(kind);
}

export function saveReceiverName(name: string): string {
  const clean = name.trim().slice(0, 40);
  if (typeof window !== 'undefined' && clean) {
    try {
      window.localStorage.setItem(STORAGE_KEY, clean);
    } catch {
      // ignore storage errors
    }
  }
  return clean;
}

export function getDeviceKindLabel(kind: ReceiverDeviceKind, lang: 'km' | 'en'): string {
  if (lang === 'km') {
    switch (kind) {
      case 'tv':
        return 'Android TV';
      case 'tablet':
        return 'Tablet';
      case 'phone':
        return 'ទូរសព្ទ';
      default:
        return 'កុំព្យូទ័រ';
    }
  }
  switch (kind) {
    case 'tv':
      return 'Android TV';
    case 'tablet':
      return 'Tablet';
    case 'phone':
      return 'Phone';
    default:
      return 'Computer';
  }
}
