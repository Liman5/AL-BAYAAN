'use client';

import { useEffect, useState } from 'react';
import { forgetAndroidSession, getAndroidActivity, isAndroidPortalClient } from '@/lib/authClient';
import { TEACHER_RETURN_PATH } from '@/lib/workspaceLogin';
import { returnToAndroidTeacher } from '@/services/android-direction-return';

export default function ReturnToTeacherPage() {
  const [attempt, setAttempt] = useState(0);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    if (!isAndroidPortalClient()) {
      window.location.replace(TEACHER_RETURN_PATH);
      return;
    }
    const controller = new AbortController();
    const start = window.setTimeout(async () => {
      const result = await returnToAndroidTeacher(controller.signal);
      if (controller.signal.aborted) return;
      if (result.status === 'ok') window.location.replace(result.destination);
      else if (result.status === 'denied') {
        if (getAndroidActivity()?.role === 'teacher') {
          window.location.replace('/auth/resume');
          return;
        }
        forgetAndroidSession();
        window.location.replace(TEACHER_RETURN_PATH);
      } else setUnavailable(true);
    }, 0);
    return () => { window.clearTimeout(start); controller.abort(); };
  }, [attempt]);
  return (
    <main className="grid min-h-dvh place-items-center bg-emerald-950 p-4">
      <section className="w-full max-w-sm rounded-3xl bg-white p-6 text-slate-900">
        <h1 className="text-xl font-bold">Retour à l’espace enseignant</h1>
        <p className="mt-2 text-sm" role="status">{unavailable ? 'Connexion momentanément indisponible.' : 'Vérification de votre session…'}</p>
        {unavailable && <button type="button" className="mt-4 rounded-xl bg-emerald-900 px-4 py-3 text-white" onClick={() => {
          setUnavailable(false);
          setAttempt(value => value + 1);
        }}>Réessayer</button>}
      </section>
    </main>
  );
}
