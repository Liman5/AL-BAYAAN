'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Monitor, Moon, Sun } from 'lucide-react';

type ThemePreference = 'system' | 'light' | 'night';
const STORAGE_KEY = 'albayaan.workspace-theme';
const options = [
  { value: 'system', label: 'Système', icon: Monitor },
  { value: 'light', label: 'Clair', icon: Sun },
  { value: 'night', label: 'Nuit', icon: Moon },
] as const;

function preferenceOf(value: string | null): ThemePreference {
  return value === 'light' || value === 'night' ? value : 'system';
}

export default function WorkspaceThemePicker({ onOpen }: { onOpen?: () => void } = {}) {
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const current = useRef<ThemePreference>('system');
  const [preference, setPreference] = useState<ThemePreference>('system');
  const [open, setOpen] = useState(false);
  const Icon = options.find((option) => option.value === preference)?.icon ?? Monitor;

  useEffect(() => {
    const workspace = container.current?.closest<HTMLElement>('[data-workspace-theme-root]');
    if (!workspace) return;
    const system = window.matchMedia('(prefers-color-scheme: dark)');
    const paint = () => {
      const next = current.current;
      setPreference(next);
      workspace.dataset.workspaceTheme = next === 'system' ? (system.matches ? 'night' : 'light') : next;
    };
    const read = () => {
      try { current.current = preferenceOf(window.localStorage.getItem(STORAGE_KEY)); } catch { /* device storage unavailable */ }
      paint();
    };
    const onStorage = (event: StorageEvent) => { if (event.key === STORAGE_KEY || event.key === null) read(); };
    read();
    system.addEventListener('change', paint);
    window.addEventListener('storage', onStorage);
    return () => {
      system.removeEventListener('change', paint);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false);
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); trigger.current?.focus(); }
    };
    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('keydown', onEscape);
    return () => {
      document.removeEventListener('pointerdown', onOutside);
      document.removeEventListener('keydown', onEscape);
    };
  }, [open]);

  function select(next: ThemePreference) {
    const workspace = container.current?.closest<HTMLElement>('[data-workspace-theme-root]');
    const followsDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    current.current = next;
    try { window.localStorage.setItem(STORAGE_KEY, next); } catch { /* apply for this visit */ }
    if (workspace) workspace.dataset.workspaceTheme = next === 'system' ? (followsDark ? 'night' : 'light') : next;
    setPreference(next);
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div ref={container} className="relative shrink-0 print:hidden">
      <button
        ref={trigger}
        type="button"
        aria-label="Thème d’affichage"
        aria-expanded={open}
        className="grid h-11 w-11 place-items-center rounded-xl border border-slate-200 bg-white text-emerald-950 shadow-sm transition-colors hover:bg-slate-100"
        onClick={() => { if (!open) onOpen?.(); setOpen(!open); }}
      >
        <Icon size={19} aria-hidden="true" />
      </button>
      {open && (
        <div role="group" aria-label="Thème d’affichage" className="absolute right-0 top-full z-50 mt-2 w-44 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl">
          {options.map(({ value, label, icon: OptionIcon }) => (
            <button
              key={value}
              type="button"
              aria-pressed={preference === value}
              onClick={() => select(value)}
              className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2.5 text-left text-sm font-medium text-slate-800 hover:bg-slate-100 aria-pressed:bg-emerald-50"
            >
              <OptionIcon size={16} aria-hidden="true" />
              <span className="flex-1">{label}</span>
              {preference === value && <Check size={16} className="text-emerald-700" aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
