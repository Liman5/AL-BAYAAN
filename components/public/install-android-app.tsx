'use client';

import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { AL_BAYAAN_APK_PATH, isInstalledAndroidApp } from '@/lib/androidAppDownload';

export default function InstallAndroidApp({ className = '' }: { className?: string }) {
  const [insideApp, setInsideApp] = useState(false);

  useEffect(() => {
    setInsideApp(isInstalledAndroidApp(navigator.userAgent));
  }, []);

  if (insideApp) return null;

  return (
    <a
      href={AL_BAYAAN_APK_PATH}
      download="AL-BAYAAN.apk"
      className={`inline-flex min-h-12 max-w-[calc(100%-2rem)] items-center gap-2.5 rounded-2xl bg-amber-300 px-3.5 py-2 font-semibold text-emerald-950 shadow-lg ring-1 ring-emerald-950/15 hover:bg-amber-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 ${className}`}
    >
      <Download size={19} className="shrink-0" aria-hidden="true" />
      <span className="leading-tight">
        <span className="block text-sm">Installer l’application</span>
        <span className="block text-[11px] font-medium">Android · APK</span>
      </span>
    </a>
  );
}
