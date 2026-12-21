'use client';

import { useEffect } from 'react';
import { isInstalledAndroidApp } from '@/lib/androidAppDownload';
import { ANDROID_RELEASE_API, ANDROID_UPDATE_PATH } from '@/lib/androidPortalRelease';

export function AndroidReleaseGuard() {
  useEffect(() => {
    if (!isInstalledAndroidApp(navigator.userAgent)) return;
    let current: AbortController | null = null;
    async function checkRelease() {
      if (document.visibilityState !== 'visible' || window.location.pathname === ANDROID_UPDATE_PATH || current) return;
      const controller = new AbortController();
      current = controller;
      const timeout = window.setTimeout(() => controller.abort(), 8_000);
      try {
        const response = await fetch(ANDROID_RELEASE_API, {
          cache: 'no-store',
          credentials: 'omit',
          signal: controller.signal,
        });
        if (response.ok && (await response.json()).required === true && !controller.signal.aborted) {
          window.location.replace(ANDROID_UPDATE_PATH);
        }
      } catch {
        // An outage must not be shown as a new release. Protected server routes
        // enforce the minimum independently once the network is available.
      } finally {
        window.clearTimeout(timeout);
        if (current === controller) current = null;
      }
    }
    void checkRelease();
    document.addEventListener('visibilitychange', checkRelease);
    window.addEventListener('pageshow', checkRelease);
    window.addEventListener('online', checkRelease);
    const interval = window.setInterval(checkRelease, 60_000);
    return () => {
      current?.abort();
      document.removeEventListener('visibilitychange', checkRelease);
      window.removeEventListener('pageshow', checkRelease);
      window.removeEventListener('online', checkRelease);
      window.clearInterval(interval);
    };
  }, []);
  return null;
}
