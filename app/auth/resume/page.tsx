'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getAndroidActivity, isAndroidPortalClient, forgetAndroidSession, touchAndroidActivity } from '@/lib/authClient';
import { isTemporarySessionFailure, workspaceForRole } from '@/lib/androidSession';
import { getPersistedSession } from '@/services/auth.service';

export default function ResumeSessionPage() {
  const router = useRouter();
  const [attempt, setAttempt] = useState(0);
  const [retry, setRetry] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const replace = (path: string) => {
      if (!controller.signal.aborted) window.location.replace(path);
    };
    const requireLogin = () => {
      if (controller.signal.aborted) return;
      forgetAndroidSession();
      router.replace('/auth/login');
    };

    async function resume() {
      if (!isAndroidPortalClient()) { router.replace('/auth/login'); return; }
      const activity = getAndroidActivity();
      if (!activity) { requireLogin(); return; }

      try {
        const { session, error } = await getPersistedSession();
        if (controller.signal.aborted) return;
        if (error && isTemporarySessionFailure(error)) { setRetry(true); return; }
        if (error || !session?.access_token) { requireLogin(); return; }

        const response = await fetch('/api/auth/resume', {
          method: 'POST',
          headers: { Authorization: `Bearer ${session.access_token}` },
          credentials: 'same-origin',
          cache: 'no-store',
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (response.status === 401 || response.status === 403) { requireLogin(); return; }
        if (!response.ok) { setRetry(true); return; }
        const result = await response.json();
        if (controller.signal.aborted) return;
        const current = getAndroidActivity();
        if (!result.success || result.destination !== workspaceForRole(activity.role) || !current
          || current.role !== activity.role || current.userId !== activity.userId) {
          requireLogin(); return;
        }
        if (!touchAndroidActivity(Date.now(), true)) { requireLogin(); return; }
        replace(result.destination);
      } catch {
        if (!controller.signal.aborted) setRetry(true);
      }
    }
    void resume();
    return () => controller.abort();
  }, [attempt, router]);

  return (
    <main className="grid min-h-dvh place-items-center bg-[#eff4ef] px-4">
      <section className="w-full max-w-sm rounded-2xl border border-emerald-100 bg-white p-6 text-center shadow-sm">
        <p className="text-sm font-bold uppercase tracking-wider text-emerald-800">AL-BAYAAN</p>
        {retry ? (
          <div className="mt-3 space-y-4">
            <p role="status">La connexion est indisponible. Votre session est conservée.</p>
            <button className="min-h-11 rounded-xl bg-emerald-800 px-5 py-2 font-semibold text-white"
              onClick={() => { setRetry(false); setAttempt(n => n + 1); }}>Réessayer</button>
            <button className="block min-h-11 w-full text-sm font-medium text-emerald-900 underline"
              onClick={() => { forgetAndroidSession(); router.replace('/auth/login'); }}>Changer de compte</button>
          </div>
        ) : <p role="status" className="mt-3">Vérification de votre session…</p>}
      </section>
    </main>
  );
}
