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

export function assignmentSubjectKey(value: string) {
  const key = subjectKey(value);
  return /^(?:maths?|mathematiques?|matematiques?|mathematics)$/.test(key) ? 'math' : key;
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

export function splitTeacherSubjects(value: string): string[] {
  return uniqueSubjects(value.split(','));
}

export function parseTeacherSubjects(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > 40) return null;
  const names: string[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string' || /[\p{Cc}\p{Cf}]/u.test(entry)) return null;
    const parts = splitTeacherSubjects(entry);
    if (!parts.length || parts.some(name => name.length > teacherSubjectMaxLength)) return null;
    names.push(...parts);
  }
  const unique = uniqueSubjects(names);
  return unique.length <= 40 ? unique : null;
}
