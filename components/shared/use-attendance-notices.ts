'use client';

import { useEffect, useState } from 'react';
import { getSessionHeaders } from '@/services/auth.service';

export type WorkspaceNotice = { id: number | string; message: string; time: string };

export function useAttendanceNotices(role: 'parent' | 'student' | 'teacher', refresh = false) {
  const [notices, setNotices] = useState<WorkspaceNotice[]>([]);
  useEffect(() => {
    const abort = new AbortController();
    let running = false;
    async function load() {
      if (running || abort.signal.aborted || document.visibilityState === 'hidden') return;
      running = true;
      try {
        const headers = await getSessionHeaders();
        if (!headers.Authorization) {
          if (!abort.signal.aborted) setNotices([]);
          return;
        }
        const response = await fetch('/api/attendance/inbox?role=' + role, { headers, cache: 'no-store', signal: abort.signal });
        if (abort.signal.aborted) return;
        if (response.status === 401 || response.status === 403) setNotices([]);
        if (response.ok) {
          const result = await response.json();
          if (!abort.signal.aborted && result.success && Array.isArray(result.notices)) setNotices(result.notices);
        }
      } catch {
        // Offline terminals and the browser retry on the next foreground check.
      } finally {
        running = false;
      }
    }
    void load();
    document.addEventListener('visibilitychange', load);
    const timer = window.setInterval(load, 45_000);
    return () => {
      abort.abort();
      document.removeEventListener('visibilitychange', load);
      window.clearInterval(timer);
    };
  }, [role, refresh]);
  return notices;
}
