import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

const isEmbeddedAndroidApp =
  Boolean(window.AndroidTVBridge) ||
  window.location.hostname === 'appassets.androidplatform.net';

if ('serviceWorker' in navigator && !isEmbeddedAndroidApp) {
  if (import.meta.env.PROD) {
    registerSW({ immediate: true });
  } else {
    // Clean up any stale dev service worker so Vite's React Refresh preamble is never bypassed
    navigator.serviceWorker.getRegistrations().then((registrations) => {
      for (const reg of registrations) {
        reg.unregister().catch(() => {});
      }
    });
    if ('caches' in window) {
      caches.keys().then((keys) => {
        for (const key of keys) {
          if (key.includes('workbox')) {
            caches.delete(key).catch(() => {});
          }
        }
      });
    }
  }
}

createRoot(document.getElementById('root')!).render(<App />);
