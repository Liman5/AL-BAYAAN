import type { UserRole } from '@/types';

export const ANDROID_ACTIVITY_COOKIE = 'albayaanAndroidActivity';
export const ANDROID_IDLE_SECONDS = 7 * 24 * 60 * 60;
const ANDROID_IDLE_MS = ANDROID_IDLE_SECONDS * 1000;
const MAX_DEVICE_CLOCK_SKEW_MS = 2 * 60 * 1000;
export const ANDROID_TOUCH_MS = 60 * 1000;
export const AUTH_ROLE_COOKIE = 'userRole';
export const AUTH_USER_COOKIE = 'userId';

const WORKSPACES: Readonly<Partial<Record<UserRole, string>>> = {
  super_admin: '/admin',
  school_admin: '/admin',
  teacher: '/teacher/dashboard',
  student: '/student/dashboard',
  parent: '/parent/dashboard',
};

export type AndroidActivity = { role: UserRole; userId: string; touchedAt: number };

export function workspaceForRole(role: unknown): string | null {
  return typeof role === 'string' && Object.prototype.hasOwnProperty.call(WORKSPACES, role)
    ? WORKSPACES[role as UserRole] ?? null
    : null;
}

export function isPrivateWorkspace(pathname: string): boolean {
  return /^\/(admin|teacher|student|parent)(\/|$)/.test(pathname);
}

export function isWorkspaceAllowedForRole(pathname: string, role: unknown): boolean {
  const workspace = workspaceForRole(role);
  if (!workspace) return false;
  const prefix = '/' + workspace.split('/')[1];
  return pathname === prefix || pathname.startsWith(prefix + '/');
}

export function isAndroidPortal(userAgent: string): boolean {
  return /\bALBAYAAN-Android\/[0-9]/.test(userAgent);
}

export function encodeAndroidActivity(role: UserRole, userId: string, now: number): string {
  return JSON.stringify({ role, userId, touchedAt: now });
}

export function verifyAndroidActivity(
  marker: string | null | undefined,
  role: string | null | undefined,
  userId: string | null | undefined,
  now = Date.now(),
): AndroidActivity | null {
  if (!marker || !workspaceForRole(role) || !userId || marker.length > 700) return null;
  try {
    const { role: savedRole, userId: savedId, touchedAt } = JSON.parse(marker);
    if (savedRole !== role || savedId !== userId || !Number.isSafeInteger(touchedAt)
      || touchedAt <= 0 || touchedAt > now + MAX_DEVICE_CLOCK_SKEW_MS || now - touchedAt >= ANDROID_IDLE_MS) return null;
    return { role: savedRole, userId: savedId, touchedAt };
  } catch {
    return null;
  }
}

export function portalAuthStorageKey(supabaseUrl: string | undefined): string | null {
  if (!supabaseUrl) return null;
  try {
    // Preserve the default Supabase storage key; changing it would orphan active sessions.
    return `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`;
  } catch {
    return null;
  }
}

export function isTemporarySessionFailure(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const { name, status } = error as { name?: string; status?: number };
  return name === 'AuthRetryableFetchError' || name === 'AbortError' || name === 'TypeError'
    || status === 0 || status === 408 || status === 429 || (typeof status === 'number' && status >= 500);
}
