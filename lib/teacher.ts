export const loginTeachingRoles = ['teacher', 'headmaster'] as const;

export function getTeacherRoleLabel(gender?: string | null, staffRole?: string | null) {
  if (staffRole === 'headmaster') return gender === 'F' ? 'Directrice · Enseignante' : 'Directeur · Enseignant';
  return gender === 'F' ? 'Enseignante' : 'Enseignant';
}