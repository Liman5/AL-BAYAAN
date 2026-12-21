export function emailForTeacher(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[a-z0-9.!#$&'*+\/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email)
    && !email.endsWith('.local') ? email : null;
}

export function phoneForTeacher(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  let digits = value.trim().replace(/[\s().-]+/g, '');
  if (digits.startsWith('00')) digits = '+' + digits.slice(2);
  if (/^\d{8}$/.test(digits)) digits = '+228' + digits;
  if (digits.startsWith('+228') && !/^\+228\d{8}$/.test(digits)) return null;
  return /^\+[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

export const TEACHER_PASSWORD_MIN_LENGTH = 6;

export const teacherPasswordValid = (value: unknown): value is string =>
  typeof value === 'string' && value.length >= TEACHER_PASSWORD_MIN_LENGTH && new TextEncoder().encode(value).length <= 72;
