'use client';

import { useEffect, useState } from 'react';
import { isAndroidBrowser, isInstalledAndroidApp, isRelatedSchoolAppInstalled } from '@/lib/androidAppDownload';

type RelatedAppsNavigator = Navigator & {
  standalone?: boolean;
  getInstalledRelatedApps?: () => Promise<Array<{ platform?: string; id?: string }>>;
};

type Visibility = { offer: boolean; android: boolean };
const HIDDEN: Visibility = { offer: false, android: false };
let inFlightCheck: Promise<boolean> | undefined;

function checkInstalledApp(browser: RelatedAppsNavigator): Promise<boolean> {
  const check = browser.getInstalledRelatedApps;
  if (!window.isSecureContext || typeof check !== 'function') return Promise.resolve(false);
  if (inFlightCheck) return inFlightCheck;

  inFlightCheck = new Promise<boolean>(resolve => {
    const timeout = window.setTimeout(() => resolve(false), 1800);
    Promise.resolve().then(() => check.call(browser)).then(
      related => { window.clearTimeout(timeout); resolve(Array.isArray(related) && isRelatedSchoolAppInstalled(related)); },
      () => { window.clearTimeout(timeout); resolve(false); },
    );
  }).finally(() => { inFlightCheck = undefined; });

  return inFlightCheck;
}

export default function useAndroidInstallVisibility(): Visibility {
  const [visibility, setVisibility] = useState<Visibility>(HIDDEN);

  useEffect(() => {
    const browser = navigator as RelatedAppsNavigator;
    if (isInstalledAndroidApp(browser.userAgent)) return;
    const android = isAndroidBrowser(browser.userAgent);
    const modes = ['standalone', 'minimal-ui', 'fullscreen'].map(mode => window.matchMedia(`(display-mode: ${mode})`));
    let active = true;
    let revision = 0;

    async function update() {
      const current = ++revision;
      if (browser.standalone || modes.some(mode => mode.matches)) {
        setVisibility(HIDDEN);
        return;
      }
      const installed = android && await checkInstalledApp(browser);
      if (active && current === revision) setVisibility(installed ? HIDDEN : { offer: true, android });
    }

    const onVisible = () => { if (document.visibilityState === 'visible') void update(); };
    void update();
    window.addEventListener('pageshow', onVisible);
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    modes.forEach(mode => mode.addEventListener?.('change', onVisible));

    return () => {
      active = false;
      window.removeEventListener('pageshow', onVisible);
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
      modes.forEach(mode => mode.removeEventListener?.('change', onVisible));
    };
  }, []);

  return visibility;
}
