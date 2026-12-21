export const DIRECTION_LOGIN_PATH = '/auth/direction';
export const TEACHER_RETURN_PATH = '/auth/login?espace=enseignant';
export type LoginWorkspace = 'direction' | 'teaching';
export type DirectionRole = 'school_admin' | 'super_admin';

export function isDirectionRole(value: unknown): value is DirectionRole {
  return value === 'school_admin' || value === 'super_admin';
}

export function canShowDirectionShortcut(staffRole: unknown) {
  return staffRole === 'headmaster';
}
