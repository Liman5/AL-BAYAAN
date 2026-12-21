import { ANDROID_TEACHER_RETURN_KEY } from '@/lib/androidDirectionReturn';
import type { UserRole } from '@/types';
import {
  ANDROID_ACTIVITY_COOKIE,
  ANDROID_IDLE_SECONDS,
  ANDROID_TOUCH_MS,
  AUTH_ROLE_COOKIE,
  AUTH_USER_COOKIE,
  encodeAndroidActivity,
  isAndroidPortal,
  portalAuthStorageKey,
  verifyAndroidActivity,
  workspaceForRole,
} from '@/lib/androidSession';

const WEB_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

function writeCookie(name: string, value: string, maxAge: number) {
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; SameSite=Lax${secure}`;
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp('(^|;)\\s*' + name + '=([^;]+)'));
  if (!match) return null;
  try { return decodeURIComponent(match[2]); } catch { return null; }
}

export function isAndroidPortalClient(): boolean {
  return typeof window !== 'undefined' && isAndroidPortal(window.navigator.userAgent);
}

export function setAuthCookies(role: UserRole, userId: string) {
  if (typeof document === 'undefined') return;
  const android = isAndroidPortalClient();
  if (android && (!workspaceForRole(role) || !userId)) return;
  const maxAge = android ? ANDROID_IDLE_SECONDS : WEB_COOKIE_MAX_AGE;
  writeCookie(AUTH_ROLE_COOKIE, role, maxAge);
  writeCookie(AUTH_USER_COOKIE, userId, maxAge);
  if (android) writeCookie(ANDROID_ACTIVITY_COOKIE, encodeAndroidActivity(role, userId, Date.now()), maxAge);
}

export function clearAuthCookies() {
  if (typeof document === 'undefined') return;
  for (const name of [AUTH_ROLE_COOKIE, AUTH_USER_COOKIE, ANDROID_ACTIVITY_COOKIE]) {
    writeCookie(name, '', 0);
  }
}

export function getAuthRoleFromCookie(): UserRole | null {
  return readCookie(AUTH_ROLE_COOKIE) as UserRole | null;
}

export function getAuthUserIdFromCookie() {
  return readCookie(AUTH_USER_COOKIE);
}

export function getAndroidActivity(now = Date.now()) {
  return verifyAndroidActivity(readCookie(ANDROID_ACTIVITY_COOKIE), getAuthRoleFromCookie(), getAuthUserIdFromCookie(), now);
}

export function touchAndroidActivity(now = Date.now(), force = false): boolean {
  const activity = getAndroidActivity(now);
  if (!activity) return false;
  if (force || now - activity.touchedAt >= ANDROID_TOUCH_MS) {
    writeCookie(AUTH_ROLE_COOKIE, activity.role, ANDROID_IDLE_SECONDS);
    writeCookie(AUTH_USER_COOKIE, activity.userId, ANDROID_IDLE_SECONDS);
    writeCookie(ANDROID_ACTIVITY_COOKIE, encodeAndroidActivity(activity.role, activity.userId, now), ANDROID_IDLE_SECONDS);
  }
  return true;
}

export function clearAndroidTeacherReturn() {
  try { sessionStorage.removeItem(ANDROID_TEACHER_RETURN_KEY); } catch { /* storage is optional */ }
}

export function forgetAndroidSession() {
  clearAuthCookies();
  clearAndroidTeacherReturn();
  const storageKey = portalAuthStorageKey(process.env.NEXT_PUBLIC_SUPABASE_URL);
  if (!storageKey) return;
  try {
    // Clear the local copy even if the device cannot reach the remote sign-out endpoint.
    localStorage.removeItem(storageKey);
    localStorage.removeItem(storageKey + '-user');
    localStorage.removeItem(storageKey + '-code-verifier');
  } catch { /* disabled storage does not authorize a workspace */ }
}
