import { BULLETIN_SUBJECTS } from './bulletins';

export const GRADE_FIELDS = ['inter1', 'inter2', 'inter3', 'dev', 'compo'] as const;
type GradeField = typeof GRADE_FIELDS[number];
export type GradeScores = Record<GradeField, number | null>;

const subjectKey = (value: string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function officialSubjectForAssignment(value: string) {
  const normalized = subjectKey(value);
  // Existing assignment spelling used by the school.
  const key = normalized === 'matematique' ? 'math' : normalized;
  if (!key) return undefined;
  return BULLETIN_SUBJECTS.find(s => [s.id, s.name, s.abbr ?? '', ...s.aliases].some(v => subjectKey(v) === key));
}

export function activeAssignment(start: string | null, end: string | null, now = Date.now()) {
  return (!start || Date.parse(start) <= now) && (!end || Date.parse(end) > now);
}

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

const validNumber = (value: unknown, max: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max;

export function parseGradeChanges(value: unknown) {
  if (!record(value) || !Object.keys(value).length) return null;
  const grades: Partial<GradeScores> = {};
  const previous: Partial<GradeScores> = {};
  for (const [key, change] of Object.entries(value)) {
    if (!(GRADE_FIELDS as readonly string[]).includes(key) || !record(change)) return null;
    const { score, outOf, previous: old } = change;
    if (!validNumber(outOf, 1000) || outOf < 0.01 || (score !== null && !validNumber(score, outOf))
      || (old !== null && !validNumber(old, 20))) return null;
    const field = key as GradeField;
    grades[field] = score === null ? null : Math.round((score / outOf) * 2000) / 100;
    previous[field] = old;
  }
  return { grades, previous };
}

export function gradeScores(row?: Partial<GradeScores> | null): GradeScores {
  return Object.fromEntries(GRADE_FIELDS.map(field => [field, row?.[field] ?? null])) as GradeScores;
}
