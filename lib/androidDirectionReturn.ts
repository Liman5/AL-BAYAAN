import { verifyAndroidActivity } from './androidSession';

export const ANDROID_TEACHER_RETURN_PATH = '/auth/retour-enseignant';
export const ANDROID_TEACHER_RETURN_KEY = 'albayaan-direction-teacher-return';
const teacherPages = /^\/teacher\/(dashboard|students|grades|exercises|planning)$/;

export function teacherReturnDestination(path: unknown): string {
  return typeof path === 'string' && teacherPages.test(path) ? path : '/teacher/dashboard';
}

export function parseTeacherReturn(value: string | null, now = Date.now()) {
  if (!value || value.length > 16_384) return null;
  try {
    const entry = JSON.parse(value);
    const activity = verifyAndroidActivity(entry.marker, 'teacher', entry.userId, now);
    if (!activity || typeof entry.accessToken !== 'string' || !entry.accessToken
      || typeof entry.refreshToken !== 'string' || !entry.refreshToken) return null;
    return {
      ...activity, marker: entry.marker as string, accessToken: entry.accessToken as string,
      refreshToken: entry.refreshToken as string, destination: teacherReturnDestination(entry.destination),
    };
  } catch { return null; }
}
