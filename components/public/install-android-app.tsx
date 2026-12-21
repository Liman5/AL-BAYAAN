'use client';

import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { AL_BAYAAN_APK_PATH, canOfferAndroidApk, isAndroidApkResponse } from '@/lib/androidAppDownload';

export default function InstallAndroidApp({ className = '' }: { className?: string }) {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    if (!canOfferAndroidApk(navigator.userAgent)) return;
    const controller = new AbortController();

    // Le bouton reste masqué si l’APK n’a pas encore été publié.
    fetch(AL_BAYAAN_APK_PATH, {
      method: 'HEAD',
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: controller.signal,
    }).then(response => {
      if (!controller.signal.aborted && isAndroidApkResponse(response)) setAvailable(true);
    }).catch(() => {
      // Le site reste utilisable si le fichier ou la connexion manque.
    });

    return () => controller.abort();
  }, []);

  if (!available) return null;

  return (
    <a
      href={AL_BAYAAN_APK_PATH}
      download="AL-BAYAAN.apk"
      className={`inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-3.5 text-xs font-bold text-emerald-950 shadow-sm ring-1 ring-emerald-900/15 hover:bg-emerald-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${className}`}
    >
      <Download size={16} aria-hidden="true" />
      Installer l’application
    </a>
  );
}
