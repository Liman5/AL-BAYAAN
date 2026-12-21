import { ANDROID_TEACHER_RETURN_KEY, ANDROID_TEACHER_RETURN_PATH, parseTeacherReturn } from '@/lib/androidDirectionReturn';
import { encodeAndroidActivity, isTemporarySessionFailure } from '@/lib/androidSession';
import { getAndroidActivity, setAuthCookies } from '@/lib/authClient';
import { DIRECTION_LOGIN_PATH } from '@/lib/workspaceLogin';
import { getPersistedSession } from './auth.service';

export async function openAndroidDirection() {
  try {
    sessionStorage.removeItem(ANDROID_TEACHER_RETURN_KEY);
    const activity = getAndroidActivity();
    if (activity?.role === 'teacher') {
      const { session } = await getPersistedSession();
      if (session?.access_token && session.refresh_token) {
        // Only the open WebView's session holds this paused teacher login. Do
        // not store the password or leave a second persistent account session.
        sessionStorage.setItem(ANDROID_TEACHER_RETURN_KEY, JSON.stringify({
          userId: activity.userId,
          marker: encodeAndroidActivity('teacher', activity.userId, activity.touchedAt),
          accessToken: session.access_token,
          refreshToken: session.refresh_token,
          destination: window.location.pathname,
        }));
        window.history.replaceState(null, '', ANDROID_TEACHER_RETURN_PATH);
        // Browsers capable of restoring the old document from history must
        // load the sentinel's own page rather than repainting teacher HTML.
        window.addEventListener('pageshow', event => {
          if (event.persisted && window.location.pathname === ANDROID_TEACHER_RETURN_PATH) window.location.reload();
        });
      }
    }
  } catch { /* A blocked storage or unavailable teacher session falls back to ordinary login. */ }
  window.location.assign(DIRECTION_LOGIN_PATH);
}

export async function returnToAndroidTeacher(signal: AbortSignal) {
  try {
    const saved = parseTeacherReturn(sessionStorage.getItem(ANDROID_TEACHER_RETURN_KEY));
    if (!saved) return { status: 'denied' as const };

    // Verify/refresh in an isolated nonpersistent client first. A suspended,
    // expired, or incorrect candidate must not displace the active app login.
    const { createClient } = await import('@supabase/supabase-js');
    const isolated = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'albayaan-direction-return-verification' },
    });
    const { data, error } = await isolated.auth.setSession({
      access_token: saved.accessToken,
      refresh_token: saved.refreshToken,
    });
    if (error) return { status: isTemporarySessionFailure(error) ? 'retry' as const : 'denied' as const };
    if (!data.session) return { status: 'denied' as const };
    if (signal.aborted) return { status: 'retry' as const };

    // setSession can refresh an expired access token. Persist the rotating
    // pair only in this tab so a transient verification error can be retried.
    sessionStorage.setItem(ANDROID_TEACHER_RETURN_KEY, JSON.stringify({
      ...saved, accessToken: data.session.access_token, refreshToken: data.session.refresh_token,
    }));
    const response = await fetch('/api/auth/return-teacher', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + data.session.access_token },
      body: JSON.stringify({ userId: saved.userId, marker: saved.marker }),
      signal,
    });
    if (signal.aborted || response.status === 429 || response.status >= 500) return { status: 'retry' as const };
    if (!response.ok || !(await response.json()).success) return { status: 'denied' as const };
    if (signal.aborted) return { status: 'retry' as const };
    const { supabase } = await import('@/lib/supabaseClient');
    const active = await supabase.auth.setSession({
      access_token: data.session.access_token, refresh_token: data.session.refresh_token,
    });
    if (active.error || !active.data.session) return { status: 'retry' as const };
    sessionStorage.removeItem(ANDROID_TEACHER_RETURN_KEY);
    setAuthCookies('teacher', saved.userId);
    return { status: 'ok' as const, destination: saved.destination };
  } catch {
    return { status: 'retry' as const };
  }
}
