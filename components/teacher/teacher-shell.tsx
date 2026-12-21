'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useAttendanceNotices } from '@/components/shared/use-attendance-notices';

import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { BarChart3, Bell, Calendar, FileText, Home, LogOut, School, Users, X } from 'lucide-react';
import { useSiteImages } from '@/components/providers/site-images-provider';
import { clearAuthCookies, isAndroidPortalClient } from '@/lib/authClient';
import { DIRECTION_LOGIN_PATH, canShowDirectionShortcut } from '@/lib/workspaceLogin';
import { signOut } from '@/services/auth.service';
import WorkspaceThemePicker from '@/components/ui/workspace-theme-picker';
import WorkspaceAndroidInstallPrompt, { WorkspaceAndroidInstallLink } from '@/components/shared/workspace-android-install';

const links = [
  ['Accueil', '/teacher/dashboard', Home], ['Élèves', '/teacher/students', Users],
  ['Notes', '/teacher/grades', BarChart3], ['Devoirs', '/teacher/exercises', FileText],
  ['Planning', '/teacher/planning', Calendar],
] as const;

type Notice = { id: number; message: string; time: string };
type Props = { children: ReactNode; userName?: string; userPhoto?: string; userRole?: string; staffRole?: string; notifications?: Notice[] };

export default function TeacherShell({ children, userName, userPhoto, userRole, staffRole, notifications: existingNotices = [] }: Props) {
  const pathname = usePathname();
  const { images } = useSiteImages();
  const [open, setOpen] = useState<'notices' | 'profile' | null>(null);
  const qrNotices = useAttendanceNotices('teacher', open === 'notices');
  const notifications = [...qrNotices, ...existingNotices];
  const [failedPhoto, setFailedPhoto] = useState('');
  const controls = useRef<HTMLDivElement>(null);
  const activeButton = useRef<HTMLButtonElement | null>(null);
  const name = userName || 'Enseignant';
  const photo = userPhoto && /^(https?:\/\/|\/(?!\/))/.test(userPhoto) && failedPhoto !== userPhoto ? userPhoto : '';
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !controls.current?.contains(event.target)) setOpen(null);
    };
    const closeWithEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(null); activeButton.current?.focus(); }
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeWithEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeWithEscape);
    };
  }, [open]);

  const toggle = (panel: 'notices' | 'profile', button: HTMLButtonElement) => {
    activeButton.current = button;
    setOpen(open === panel ? null : panel);
  };

  function navigation(mobile: boolean) {
    return links.map(([label, href, Icon]) => {
      const active = pathname === href;
      return <Link key={href} href={href} onClick={() => setOpen(null)} aria-current={active ? 'page' : undefined}
        className={`flex min-w-0 items-center justify-center gap-1 rounded-xl font-semibold focus-visible:outline-2 focus-visible:outline-emerald-600 ${mobile ? 'min-h-11 flex-col px-0.5 text-[11px]' : 'min-h-10 gap-2 px-3 text-sm'} ${active ? 'bg-emerald-100 text-emerald-950' : 'text-slate-700 hover:bg-slate-100'}`}>
        <Icon size={18} aria-hidden="true" /><span>{label}</span>
      </Link>;
    });
  }

  return <div data-workspace-theme-root className="min-h-screen min-w-0 bg-slate-50 text-slate-900">
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white">
      <div className="relative mx-auto flex h-[3.25rem] sm:h-16 max-w-screen-2xl items-center justify-between gap-2 px-3 sm:px-6">
        <Link href="/teacher/dashboard" onClick={() => setOpen(null)} className="flex min-w-0 items-center gap-2.5 min-h-11">
          <span className="relative h-8 w-8 sm:h-9 sm:w-9 shrink-0 overflow-hidden rounded-lg border border-emerald-100"><Image src={images.logo} fill sizes="36px" className="object-cover" alt="" /></span>
          <span className="min-w-0"><span className="block text-sm font-bold leading-tight text-emerald-950">AL-BAYAAN</span><span className="block text-xs text-slate-600">Espace enseignant</span></span>
        </Link>
        <nav aria-label="Espace enseignant" className="hidden gap-1 lg:flex">{navigation(false)}</nav>
        <div ref={controls} className="flex shrink-0 items-center gap-1.5 sm:gap-3">
          <WorkspaceThemePicker onOpen={() => setOpen(null)} />
          <button type="button" aria-label={notifications.length ? 'Notifications : ' + notifications.length : 'Notifications'}
            aria-expanded={open === 'notices'} aria-controls={open === 'notices' ? 'teacher-notices' : undefined}
            onClick={event => toggle('notices', event.currentTarget)}
            className="relative grid h-11 w-11 place-items-center rounded-xl text-emerald-950 hover:bg-emerald-50 aria-expanded:bg-emerald-100">
            <Bell size={21} aria-hidden="true" />
            {notifications.length > 0 && <span className="absolute right-0.5 top-0.5 rounded-full bg-emerald-700 px-1 text-[10px] font-bold text-white">{notifications.length > 99 ? '99+' : notifications.length}</span>}
          </button>
          <button type="button" aria-label="Mon profil" aria-expanded={open === 'profile'} aria-controls={open === 'profile' ? 'teacher-profile' : undefined}
            onClick={event => toggle('profile', event.currentTarget)}
            className="flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl p-1 hover:bg-emerald-50 aria-expanded:bg-emerald-100">
            <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full bg-emerald-100 text-sm font-bold text-emerald-950">
              {photo ? <img src={photo} alt="Photo de profil" className="h-full w-full object-cover" onError={() => setFailedPhoto(photo)} /> : initials}
            </span>
            <span className="hidden max-w-32 truncate text-sm font-semibold xl:block">{name}</span>
          </button>
          {open && <section id={open === 'notices' ? 'teacher-notices' : 'teacher-profile'} aria-labelledby="teacher-popover-title"
            className="absolute inset-x-3 top-full mt-2 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl sm:left-auto sm:right-6 sm:w-96">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-emerald-50 px-4 py-2">
              <h2 id="teacher-popover-title" className="font-semibold text-emerald-950">{open === 'notices' ? 'Notifications' : 'Mon profil'}</h2>
              <button type="button" className="grid h-11 w-11 place-items-center rounded-lg hover:bg-emerald-100" aria-label="Fermer"
                onClick={() => { setOpen(null); activeButton.current?.focus(); }}><X size={18} aria-hidden="true" /></button>
            </div>
            {open === 'notices' ? <div className="max-h-[min(55dvh,24rem)] overflow-y-auto overscroll-contain">
              {notifications.length ? <ul className="divide-y divide-slate-100">
                {notifications.map(notice => <li key={notice.id} className="break-words px-4 py-3 text-sm"><p>{notice.message}</p><p className="mt-1 text-xs text-slate-600">{notice.time}</p></li>)}
              </ul> : <p className="px-4 py-6 text-sm text-slate-600">Aucune notification pour le moment.</p>}
            </div> : <div className="space-y-2 px-4 py-3">
              <p className="break-words font-semibold">{name}</p><p className="text-sm text-slate-600">{userRole}</p>
              {canShowDirectionShortcut(staffRole) && <Link href={DIRECTION_LOGIN_PATH} prefetch={false} onClick={event => {
                setOpen(null);
                if (isAndroidPortalClient()) {
                  event.preventDefault();
                  void import('@/services/android-direction-return').then(({ openAndroidDirection }) => openAndroidDirection(), () => window.location.assign(DIRECTION_LOGIN_PATH));
                }
              }}
                className="flex min-h-12 items-center gap-2.5 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-950 hover:bg-emerald-100">
                <School size={18} className="shrink-0" aria-hidden="true" />
                <span>Accéder à la direction <span className="block text-xs font-normal text-emerald-800">Connexion administrateur requise</span></span>
              </Link>}
              <WorkspaceAndroidInstallLink className="flex min-h-11 items-center gap-2.5 rounded-xl bg-slate-50 px-3 py-2 text-sm font-semibold text-emerald-950 hover:bg-emerald-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700" />
              <button type="button" onClick={async () => { try { await signOut(); } finally { clearAuthCookies(); window.location.assign('/auth/login'); } }}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-red-700 hover:bg-red-50"><LogOut size={16} aria-hidden="true" /> Déconnexion</button>
            </div>}
          </section>}
        </div>
      </div>
    </header>
    <main className="mx-auto w-full min-w-0 max-w-screen-2xl px-3 pb-[calc(4.5rem+env(safe-area-inset-bottom))] pt-4 sm:px-6 sm:pt-6 lg:pb-12">
      <WorkspaceAndroidInstallPrompt className="mb-4 sm:mb-6" />
      {children}
    </main>
    <nav aria-label="Espace enseignant" className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white px-1 pt-0.5 pb-[calc(.125rem+env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(15,23,42,.06)] lg:hidden">
      <div className="grid grid-cols-5 gap-1">{navigation(true)}</div>
    </nav>
  </div>;
}
