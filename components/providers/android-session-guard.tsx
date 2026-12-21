'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { forgetAndroidSession, getAndroidActivity, isAndroidPortalClient, touchAndroidActivity } from '@/lib/authClient';
import { isPrivateWorkspace, isWorkspaceAllowedForRole } from '@/lib/androidSession';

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
    const validated = () => {
      if (document.visibilityState !== 'visible' || leaving || !isPrivateWorkspace(window.location.pathname)) return false;
      const activity = getAndroidActivity();
      if (!activity) { expire(); return false; }
      // A previous WebView history document can be restored without a
      // network request. Never renew a different role in that document.
      if (!isWorkspaceAllowedForRole(window.location.pathname, activity.role)) {
        leaving = true;
        window.location.replace('/auth/resume');
        return false;
      }
      return true;
    };
    const check = () => { validated(); };
    const reopen = () => {
      if (validated() && !touchAndroidActivity(Date.now(), true)) expire();
    };
    const touch = (event: Event) => {
      if (event.isTrusted && validated() && !touchAndroidActivity()) expire();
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
