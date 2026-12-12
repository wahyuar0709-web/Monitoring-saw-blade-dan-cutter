import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if (import.meta.env.DEV && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((registrations) => {
      registrations.forEach((registration) => {
        const scriptUrl =
          registration.active?.scriptURL ||
          registration.waiting?.scriptURL ||
          registration.installing?.scriptURL ||
          '';
        if (scriptUrl.includes('dev-sw.js') || scriptUrl.includes('sw.js')) {
          registration.unregister().catch(() => {});
        }
      });
    })
    .catch(() => {});
  if (typeof caches !== 'undefined') {
    caches
      .keys()
      .then((keys) => {
        keys
          .filter((k) => k.includes('workbox') || k.includes('precache'))
          .forEach((k) => {
            caches.delete(k).catch(() => {});
          });
      })
      .catch(() => {});
  }
}

createRoot(document.getElementById('root')!).render(<App />);
