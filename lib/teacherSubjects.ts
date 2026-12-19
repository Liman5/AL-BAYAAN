export const predefinedTeacherSubjects = [
  'Mathématiques', 'Français', 'Sciences Naturelles', 'Anglais', 'Histoire', 'Géographie', 'Éducation Physique',
] as const;

export const teacherSubjectMaxLength = 80;

export function cleanSubject(value: string) {
  return value.normalize('NFC').trim().replace(/\s+/gu, ' ');
}

export function subjectKey(value: string) {
  return cleanSubject(value).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function uniqueSubjects(values: readonly string[]) {
  const keys = new Set<string>();
  return values.map(cleanSubject).filter((name) => {
    const key = subjectKey(name);
    if (!key || keys.has(key)) return false;
    keys.add(key);
    return true;
  });
}

export function parseTeacherSubjects(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > 40 || value.some((name) =>
    typeof name !== 'string' || /[\p{Cc}\p{Cf}]/u.test(name) ||
    !cleanSubject(name) || cleanSubject(name).length > teacherSubjectMaxLength
  )) return null;
  return uniqueSubjects(value);
}
