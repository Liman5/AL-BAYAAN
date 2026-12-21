'use client';

import { useEffect, useId, useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { AL_BAYAAN_APK_PATH } from '@/lib/androidAppDownload';
import useAndroidInstallVisibility from '@/hooks/use-android-install-visibility';

const DISMISS_SESSION = 'albayaan:android-prompt-later';
const DISMISS_INSTALLED = 'albayaan:android-prompt-installed';
let dismissedInMemory = false;

export function WorkspaceAndroidInstallLink({ className = '' }: { className?: string }) {
  const { offer } = useAndroidInstallVisibility();
  if (!offer) return null;
  return (
    <a href={AL_BAYAAN_APK_PATH} download="AL-BAYAAN.apk" className={className}>
      <Download size={17} className="shrink-0" aria-hidden="true" />
      <span>Installer l’application <span className="block text-xs font-normal opacity-80">Android · APK</span></span>
    </a>
  );
}

export default function WorkspaceAndroidInstallPrompt({ className = '' }: { className?: string }) {
  const { offer, android } = useAndroidInstallVisibility();
  const [dismissed, setDismissed] = useState(true);
  const titleId = useId();

  useEffect(() => {
    function readDismissal() {
      let stored = false;
      try {
        stored = sessionStorage.getItem(DISMISS_SESSION) === '1' || localStorage.getItem(DISMISS_INSTALLED) === '1';
      } catch {
        // The same-document fallback still allows dismissal.
      }
      setDismissed(dismissedInMemory || stored);
    }

    readDismissal();
    window.addEventListener('storage', readDismissal);
    return () => window.removeEventListener('storage', readDismissal);
  }, []);

  function dismiss(alreadyInstalled = false) {
    dismissedInMemory = true;
    setDismissed(true);
    try {
      if (alreadyInstalled) localStorage.setItem(DISMISS_INSTALLED, '1');
      else sessionStorage.setItem(DISMISS_SESSION, '1');
    } catch {
      // No storage permission is necessary to close the banner.
    }
  }

  if (!offer || !android || dismissed) return null;

  return (
    <aside aria-labelledby={titleId} className={`relative flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-950 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-4 ${className}`}>
      <div className="flex min-w-0 items-start gap-2.5 pr-10 sm:pr-0">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-800">
          <Smartphone size={20} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p id={titleId} className="text-sm font-bold">AL-BAYAAN sur votre téléphone</p>
          <p className="text-xs text-slate-600">Retrouvez votre espace depuis l’écran d’accueil.</p>
        </div>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 sm:mr-10 sm:justify-end">
        <a href={AL_BAYAAN_APK_PATH} download="AL-BAYAAN.apk"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-700 px-3 text-sm font-semibold text-white hover:bg-emerald-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700">
          <Download size={17} aria-hidden="true" /> Installer l’application
        </a>
        <button type="button" onClick={() => dismiss(true)}
          className="min-h-11 shrink-0 rounded-lg px-2 text-xs font-semibold text-emerald-950 underline decoration-emerald-400 underline-offset-2 hover:bg-emerald-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700">
          Déjà installée
        </button>
      </div>
      <button type="button" onClick={() => dismiss()} aria-label="Fermer l’invitation à installer l’application"
        className="absolute right-1.5 top-1.5 grid h-11 w-11 place-items-center rounded-xl text-slate-600 hover:bg-emerald-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700 sm:right-2 sm:top-2">
        <X size={18} aria-hidden="true" />
      </button>
    </aside>
  );
}
