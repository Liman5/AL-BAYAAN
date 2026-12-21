'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowLeft, Eye, EyeOff, LockKeyhole, School } from 'lucide-react';
import { setAuthCookies } from '@/lib/authClient';
import { isDirectionRole } from '@/lib/workspaceLogin';
import { signIn } from '@/services/auth.service';
import WorkspaceThemePicker from '@/components/ui/workspace-theme-picker';

const REMEMBERED_EMAIL = 'albayaan-direction-email';

export default function DirectionLoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [visible, setVisible] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      const saved = localStorage.getItem(REMEMBERED_EMAIL);
      if (saved) { setEmail(saved); setRemember(true); }
    } catch { /* Storage may be disabled on shared or private devices. */ }
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (working) return;
    setError('');
    setWorking(true);
    const result = await signIn(email, password, undefined, 'direction');
    if (!result.data?.user?.id || !isDirectionRole(result.data?.directionRole)) {
      setWorking(false);
      setError(result.error?.message || 'Connectez-vous avec votre compte administrateur.');
      return;
    }
    try {
      if (remember) localStorage.setItem(REMEMBERED_EMAIL, email.trim());
      else localStorage.removeItem(REMEMBERED_EMAIL);
    } catch { /* Remembering the email is optional. */ }
    setPassword('');
    setAuthCookies(result.data.directionRole, result.data.user.id);
    window.location.replace('/admin');
  }

  const field = 'w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-3 text-base text-slate-900 focus:outline-2 focus:outline-emerald-600';

  return (
    <main data-workspace-theme-root className="grid min-h-dvh place-items-center bg-gradient-to-br from-emerald-950 via-emerald-900 to-slate-900 px-3 py-6 sm:px-6">
      <section className="w-full max-w-md rounded-3xl bg-white p-4 shadow-xl sm:p-7">
        <div className="flex min-w-0 items-center justify-between gap-2">
        <Link href="/teacher/dashboard" prefetch={false} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-emerald-900 hover:underline">
          <ArrowLeft size={17} aria-hidden="true" /> Retour à l’espace enseignant
        </Link>
          <WorkspaceThemePicker />
        </div>
        <header className="my-3 flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-900"><School size={23} aria-hidden="true" /></span>
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-slate-950 sm:text-2xl">Accéder à la direction</h1>
            <p className="mt-1 text-sm text-slate-700">Connectez-vous avec votre compte administrateur, distinct de votre compte enseignant.</p>
          </div>
        </header>
        {error && <p role="alert" className="my-3 break-words rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-900">{error}</p>}
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1">
            <label htmlFor="direction-email" className="text-sm font-semibold text-slate-900">E-mail administrateur</label>
            <input id="direction-email" name="username" type="email" autoComplete="username" maxLength={254} required value={email}
              onChange={event => setEmail(event.target.value)} className={field} />
          </div>
          <div className="space-y-1">
            <label htmlFor="direction-password" className="text-sm font-semibold text-slate-900">Mot de passe administrateur</label>
            <div className="relative">
              <input id="direction-password" name="password" type={visible ? 'text' : 'password'} autoComplete="current-password"
                required value={password} onChange={event => setPassword(event.target.value)} className={field + ' pr-12'} />
              <button type="button" className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-r-xl text-slate-600"
                aria-label={visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} aria-controls="direction-password"
                onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}</button>
            </div>
          </div>
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={remember} onChange={event => {
              setRemember(event.target.checked);
              if (!event.target.checked) try { localStorage.removeItem(REMEMBERED_EMAIL); } catch { /* optional */ }
            }} className="h-4 w-4 shrink-0 accent-emerald-700" />
            Mémoriser mon e-mail sur cet appareil
          </label>
          <button type="submit" disabled={working} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 font-semibold text-white hover:bg-emerald-900 disabled:opacity-60">
            <LockKeyhole size={17} aria-hidden="true" /> {working ? 'Connexion…' : 'Se connecter à la direction'}
          </button>
        </form>
      </section>
    </main>
  );
}
