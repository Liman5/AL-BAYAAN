'use client';

import { useEffect, useRef } from 'react';
import { isRefreshPull, REFRESH_PULL_THRESHOLD } from '@/lib/pullToRefresh';

const blocked = 'form, input, textarea, select, [contenteditable="true"], [role="dialog"], [data-no-pull-refresh]';

type Pull = { id: number; x: number; y: number; distance: number; engaged: boolean };

function startsAtScrollTop(target: Element, page: HTMLElement) {
  if (page.scrollTop > 1 || window.scrollY > 1) return false;
  for (let item: Element | null = target; item && item !== page; item = item.parentElement) {
    if (item.scrollTop > 1 || item.closest('[aria-modal="true"], dialog[open]')) return false;
  }
  return true;
}

export default function PullToRefresh() {
  const indicator = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const page = document.documentElement;
    const chip = indicator.current;
    if (!chip || (!navigator.maxTouchPoints && !matchMedia('(any-pointer: coarse)').matches)) return;

    // Prevent the browser's own pull-to-refresh from racing this gesture.
    page.dataset.albayaanPullRefresh = 'true';
    let active: Pull | null = null;
    let pendingReload = false;
    let resetTimer: number | undefined;

    function show(label: string, phase: string) {
      if (!chip) return;
      if (chip.textContent !== label) chip.textContent = label;
      chip.dataset.phase = phase;
    }

    function release() {
      active = null;
      document.removeEventListener('touchmove', move);
      if (!pendingReload) show('', 'idle');
    }

    function start(event: TouchEvent) {
      if (active) release(); // A second finger cancels, so pinch gestures stay native.
      if (pendingReload || event.touches.length !== 1 || !(event.target instanceof Element)) return;
      if (event.target.closest(blocked)
        || (document.activeElement instanceof Element && document.activeElement.matches('input, textarea, select, [contenteditable="true"]'))
        || document.querySelector('dialog[open], [aria-modal="true"]')) return;
      if (!startsAtScrollTop(event.target, page)) return;
      const touch = event.touches[0];
      active = { id: touch.identifier, x: touch.clientX, y: touch.clientY, distance: 0, engaged: false };
      document.addEventListener('touchmove', move, { passive: false });
    }

    function move(event: TouchEvent) {
      if (!active) return;
      const touch = event.touches[0];
      if (event.touches.length !== 1 || touch.identifier !== active.id || !event.cancelable
        || page.scrollTop > 1 || window.scrollY > 1) { release(); return; }
      const dy = touch.clientY - active.y;
      const dx = touch.clientX - active.x;
      if (dy < -8 || (!isRefreshPull(dx, dy) && Math.abs(dx) > 16)) { release(); return; }
      if (!active.engaged && !isRefreshPull(dx, dy)) return;
      if (dy <= 0) { release(); return; }
      active.engaged = true;
      active.distance = dy;
      event.preventDefault();
      show(dy >= REFRESH_PULL_THRESHOLD ? 'Relâchez pour actualiser' : 'Tirez pour actualiser', 'pulling');
    }

    function end(event: TouchEvent) {
      if (!active) return;
      const touch = Array.from(event.changedTouches).find(point => point.identifier === active?.id);
      const refresh = Boolean(touch && active.engaged && active.distance >= REFRESH_PULL_THRESHOLD
        && isRefreshPull(touch.clientX - active.x, touch.clientY - active.y, REFRESH_PULL_THRESHOLD));
      release();
      if (!refresh) return;
      window.clearTimeout(resetTimer);
      if (!navigator.onLine) {
        show('Hors connexion', 'pulling');
        resetTimer = window.setTimeout(() => show('', 'idle'), 1500);
        return;
      }
      pendingReload = true;
      show('Actualisation…', 'reloading');
      resetTimer = window.setTimeout(() => window.location.reload(), 100);
    }

    document.addEventListener('touchstart', start, { passive: true });
    document.addEventListener('touchend', end, { passive: true });
    document.addEventListener('touchcancel', release, { passive: true });
    return () => {
      window.clearTimeout(resetTimer);
      delete page.dataset.albayaanPullRefresh;
      document.removeEventListener('touchstart', start);
      document.removeEventListener('touchend', end);
      document.removeEventListener('touchcancel', release);
      release();
    };
  }, []);

  return (
    <div
      ref={indicator}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-phase="idle"
      className="albayaan-pull-refresh"
    />
  );
}
