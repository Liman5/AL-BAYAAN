'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import {
  ArrowUpRight,
  BadgeCheck,
  BookOpen,
  CalendarDays,
  CalendarCheck2,
  CreditCard,
  FileText,
  GraduationCap,
  IdCard,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  LogOut,
  QrCode,
  Smartphone,
  Users,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useSiteImages } from '@/components/providers/site-images-provider';
import { clearAuthCookies, isAndroidPortalClient } from '@/lib/authClient';
import { signOut } from '@/services/auth.service';
import { ANDROID_TEACHER_RETURN_PATH } from '@/lib/androidDirectionReturn';
import { TEACHER_RETURN_PATH } from '@/lib/workspaceLogin';
import { WorkspaceAndroidInstallLink } from '@/components/shared/workspace-android-install';

export type AdminPage =
  | 'dashboard'
  | 'students'
  | 'teachers'
  | 'classes'
  | 'sections'
  | 'reports'
  | 'payments'
  | 'passages'
  | 'images'
  | 'academic-years'
  | 'badges'
  | 'badges-staff'
  | 'id-cards'
  | 'terminals'
  | 'attendance-control';

interface NavItem {
  id: AdminPage;
  label: string;
  icon: LucideIcon;
  badgeKey?: 'students' | 'teachers' | 'classes';
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Pilotage',
    items: [
      { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
      { id: 'reports', label: 'Rapports & bulletins', icon: FileText },
    ],
  },
  {
    label: 'Scolarité',
    items: [
      { id: 'students', label: 'Élèves', icon: Users, badgeKey: 'students' },
      { id: 'teachers', label: 'Enseignants', icon: GraduationCap, badgeKey: 'teachers' },
      { id: 'id-cards', label: 'Cartes d’identité', icon: IdCard },
      { id: 'classes', label: 'Classes', icon: BookOpen, badgeKey: 'classes' },
      { id: 'sections', label: 'Sections', icon: Layers },
      { id: 'passages', label: 'Passage d’année', icon: ArrowUpRight },
    ],
  },
  {
    label: 'Présence & badges',
    items: [
      { id: 'badges', label: 'Badges QR', icon: QrCode },
      { id: 'badges-staff', label: 'Badges personnel', icon: BadgeCheck },
      { id: 'attendance-control', label: 'Centre de contrôle de présence', icon: CalendarCheck2 },
      { id: 'terminals', label: 'Terminaux scanners', icon: Smartphone },
    ],
  },
  {
    label: 'Administration',
    items: [
      { id: 'payments', label: 'Paiements', icon: CreditCard },
      { id: 'academic-years', label: 'Années scolaires', icon: CalendarDays },
      { id: 'images', label: 'Images du site', icon: ImageIcon },
    ],
  },
];

interface AdminSidebarProps {
  currentPage: AdminPage;
  onNavigate: (page: AdminPage) => void;
  isOpen?: boolean;
  onClose?: () => void;
  badges?: Partial<Record<'students' | 'teachers' | 'classes', number>>;
}

export default function AdminSidebar({
  currentPage,
  onNavigate,
  isOpen = false,
  onClose,
  badges = {},
}: AdminSidebarProps) {
  const { images } = useSiteImages();
  const drawerRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const desktop = window.matchMedia('(min-width: 1024px)');
    if (desktop.matches) { onClose?.(); return; }
    const trigger = document.querySelector<HTMLButtonElement>('[aria-controls="admin-navigation"]');
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const moveFocus = window.requestAnimationFrame(() => closeRef.current?.focus());
    const onResize = (event: MediaQueryListEvent) => { if (event.matches) onClose?.(); };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose?.(); }
      if (event.key !== 'Tab') return;
      const items = drawerRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href]');
      if (!items?.length) return;
      const first = items[0], last = items[items.length - 1];
      const focus = document.activeElement;
      if (event.shiftKey && (focus === first || !drawerRef.current?.contains(focus))) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && (focus === last || !drawerRef.current?.contains(focus))) {
        event.preventDefault(); first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    desktop.addEventListener('change', onResize);
    return () => {
      window.cancelAnimationFrame(moveFocus);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
      desktop.removeEventListener('change', onResize);
      if (!desktop.matches) window.requestAnimationFrame(() => trigger?.focus({ preventScroll: true }));
    };
  }, [isOpen, onClose]);

  const handleNavigate = (page: AdminPage) => {
    onNavigate(page);
    onClose?.();
  };

  const handleLogout = async () => {
    try {
      if (isAndroidPortalClient()) await signOut();
    } finally {
      clearAuthCookies();
      window.location.href = '/auth/login';
    }
  };

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-sm lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        id="admin-navigation"
        ref={drawerRef}
        role={isOpen ? 'dialog' : undefined}
        aria-label="Navigation de l’administration"
        aria-modal={isOpen ? true : undefined}
        className={`fixed inset-y-0 left-0 z-50 flex w-[min(20rem,calc(100%-2.75rem))] shrink-0 flex-col lg:w-72 overflow-hidden bg-gradient-to-b from-emerald-950 via-emerald-900 to-slate-950 text-white shadow-2xl transition-transform duration-200 motion-reduce:transition-none lg:visible lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0 ${
          isOpen ? 'visible translate-x-0' : 'invisible -translate-x-full'
        }`}
      >
        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-amber-400/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 -left-16 h-56 w-56 rounded-full bg-emerald-400/10 blur-3xl" />


        {/* Marque */}
        <div className="relative flex items-center justify-between border-b border-white/10 px-5 py-5">
          <div className="flex items-center gap-3">
            <div className="relative h-12 w-12 overflow-hidden rounded-2xl bg-white/10 ring-2 ring-amber-300/40 shadow-lg">
              <Image
                src={images.logo}
                alt="Logo AL-BAYAAN"
                fill
                sizes="48px"
                className="object-cover"
              />
            </div>
            <div className="min-w-0">
              <p className="truncate text-base font-bold leading-tight tracking-tight">AL-BAYAAN</p>
              <p className="mt-0.5 text-[11px] font-medium uppercase tracking-[0.18em] text-emerald-200/70">
                Administration
              </p>
            </div>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-emerald-100 transition-colors hover:bg-white/10 lg:hidden"
            aria-label="Fermer le menu"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 sm:px-4 sm:py-5">
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="mb-5 last:mb-0">
              <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-200/50">
                {group.label}
              </p>
              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = currentPage === item.id;
                  const badge = item.badgeKey ? badges[item.badgeKey] : undefined;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavigate(item.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`group flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-all duration-200 ${
                        active
                          ? 'bg-gradient-to-r from-amber-300 to-amber-400 text-emerald-950 shadow-lg shadow-amber-500/20'
                          : 'text-emerald-100/85 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <Icon
                        size={18}
                        className={`shrink-0 transition-transform group-hover:scale-110 ${
                          active ? 'text-emerald-950' : 'text-amber-300/80'
                        }`}
                      />
                      <span className="min-w-0 flex-1">{item.label}</span>
                      {badge !== undefined && badge > 0 && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                            active
                              ? 'bg-emerald-900 text-amber-300'
                              : 'bg-amber-400/20 text-amber-300'
                          }`}
                        >
                          {badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="relative shrink-0 space-y-1.5 border-t border-white/10 px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
          <WorkspaceAndroidInstallLink className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-100/10 px-2 py-2 text-center text-sm font-semibold text-emerald-50 hover:bg-emerald-100/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300" />
          <Link
            href={TEACHER_RETURN_PATH}
            prefetch={false}
            onClick={event => {
              if (!isAndroidPortalClient()) return;
              event.preventDefault();
              window.location.replace(ANDROID_TEACHER_RETURN_PATH);
            }}
            title="Revenir à l’espace enseignant"
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-100/10 px-2 py-2.5 text-center text-sm font-semibold text-emerald-50 transition-colors hover:bg-emerald-100/20"
          >
            <UserRound size={16} className="shrink-0" aria-hidden="true" />
            Revenir à l’espace enseignant
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-white/5 px-4 py-2.5 text-sm font-medium text-emerald-100/80 transition-colors hover:bg-red-500/20 hover:text-red-200"
          >
            <LogOut size={16} />
            Déconnexion
          </button>
        </div>
      </aside>
    </>
  );
}

