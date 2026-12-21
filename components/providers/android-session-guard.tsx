'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { forgetAndroidSession, getAndroidActivity, isAndroidPortalClient, touchAndroidActivity } from '@/lib/authClient';
import { isPrivateWorkspace } from '@/lib/androidSession';

export function AndroidSessionGuard() {
  const pathname = usePathname();
  useEffect(() => {
    if (!isAndroidPortalClient() || !isPrivateWorkspace(pathname)) return;
    let leaving = false;
    const expire = () => {
      if (leaving) return;
      leaving = true;
      forgetAndroidSession();
      window.location.replace('/auth/login');
    };
    const check = () => {
      if (document.visibilityState === 'visible' && !getAndroidActivity()) expire();
    };
    const reopen = () => {
      if (document.visibilityState === 'visible' && !leaving && !touchAndroidActivity(Date.now(), true)) expire();
    };
    const touch = (event: Event) => {
      if (event.isTrusted && document.visibilityState === 'visible' && !leaving && !touchAndroidActivity()) expire();
    };

    check();
    document.addEventListener('visibilitychange', reopen);
    window.addEventListener('pageshow', reopen);
    for (const event of ['pointerdown', 'keydown', 'wheel']) {
      window.addEventListener(event, touch, { capture: true, passive: true });
    }
    const timer = window.setInterval(check, 60 * 1000);
    return () => {
      document.removeEventListener('visibilitychange', reopen);
      window.removeEventListener('pageshow', reopen);
      for (const event of ['pointerdown', 'keydown', 'wheel']) {
        window.removeEventListener(event, touch, true);
      }
      window.clearInterval(timer);
    };
  }, [pathname]);

  return null;
}
