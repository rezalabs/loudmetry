'use client';

import { useEffect } from 'react';
import { BASE_PATH } from '@/lib/site-paths';

const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const SERVICE_WORKER_URL = `${BASE_PATH}/service-worker.js`;

/**
 * Registers the service worker for offline caching and PWA support in production,
 * and aggressively unregisters all service workers during development to prevent
 * stale cache interference with hot reloading.
 * Renders nothing. All logic is contained in the useEffect lifecycle.
 */
export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    if (!IS_PRODUCTION) {
      navigator.serviceWorker.getRegistrations().then((registrations) => {
        for (const reg of registrations) {
          reg.unregister();
        }
      });
      return;
    }

    const register = async () => {
      try {
        await navigator.serviceWorker.register(SERVICE_WORKER_URL);
      } catch (err) {
        console.error('Service worker registration failed:', err);
      }
    };

    // Hydration can finish after the window load event, so a listener added
    // here would never run on fast loads. Register immediately when load has
    // already fired.
    if (document.readyState === 'complete') {
      register();
      return;
    }

    window.addEventListener('load', register);
    return () => window.removeEventListener('load', register);
  }, []);

  return null;
}
