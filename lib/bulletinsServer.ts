import type { SupabaseClient } from '@supabase/supabase-js';
import {
  BULLETIN_SUBJECTS,
  DEFAULT_BULLETIN_CONFIG,
  EMPTY_GRADE_VALUES,
  buildBulletinData,
  normaliseAppreciationChoice,
  normaliseAppreciationMode,
  normaliseDistinction,
  normaliseDistinctionChoice,
  normalisePeriod,
  toNote,
  toText,
  type AppreciationMode,
  type BulletinConfig,
  type BulletinGradeInput,
  type BulletinPayload,
  type BulletinPeriodKey,
  type BulletinRow,
  type BulletinStudentInput,
  type BulletinSummaryInput,
} from '@/lib/bulletins';

// ============================================================
// AL-BAYAAN — Chargement des données d'un bulletin (serveur)
//
// Sources :
//   * classes + student_enrollments + students + users
//   * bulletin_grades    (notes brutes : inter1/inter2/inter3/dev/compo)
//   * bulletin_summaries (vie scolaire du bulletin)
//   * class_assignments  (nom de l'enseignant par matière)
//
// Les rangs et statistiques de classe sont calculés par
// buildBulletinData() dans lib/bulletins.ts.
// ============================================================

export const BULLETIN_MIGRATION_HINT =
  'Tables du bulletin absentes : exécutez « npm run db:sql prisma/sql/38-bulletins.sql » (ou collez ce fichier dans Supabase → SQL Editor).';

export const BULLETIN_OVERRIDES_MIGRATION_HINT =
  'Colonnes de contrôle du bulletin absentes : exécutez prisma/sql/39-bulletin-overrides.sql dans Supabase → SQL Editor pour enregistrer les appréciations manuscrites/personnalisées et les distinctions choisies.';

export const BULLETIN_SETTINGS_MIGRATION_HINT =
  'Table de configuration du bulletin absente : exécutez prisma/sql/40-bulletin-settings.sql dans Supabase → SQL Editor pour enregistrer la configuration globale du bulletin.';

export function isMissingColumnError(error: unknown): boolean {
  const value = error as { code?: string; message?: string } | null;
  const text = `${value?.code || ''} ${value?.message || ''}`.toLowerCase();
  return (
    text.includes('42703') ||
    text.includes('pgrst204') ||
    (text.includes('column') && text.includes('does not exist')) ||
    (text.includes('could not find') && text.includes('column'))
  );
}

/** Violation NOT NULL (colonnes pas encore rendues héritables par la migration 40). */
export function isNotNullViolation(error: unknown): boolean {
  const value = error as { code?: string; message?: string } | null;
  const text = `${value?.code || ''} ${value?.message || ''}`.toLowerCase();
  return text.includes('23502') || text.includes('not-null') || text.includes('null value in column');
}

export function isMissingTableError(error: unknown): boolean {
  const value = error as { code?: string; message?: string } | null;
  const text = `${value?.code || ''} ${value?.message || ''}`.toLowerCase();
  // Erreur de COLONNE (migration 39 non appliquée) ≠ table manquante.
  if (text.includes('42703') || text.includes('pgrst204')) return false;
  return (
    text.includes('42p01') ||
    text.includes('pgrst205') ||
    (text.includes('relation') && text.includes('does not exist')) ||
    (text.includes('table') && text.includes('does not exist')) ||
    text.includes('could not find the table') ||
    (text.includes('schema cache') && !text.includes('column'))
  );
}

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export interface BulletinYear {
  id: string;
  name: string;
}

export interface BulletinsClassInfo {
  id: string;
  name: string;
  level: string;
  academicYearId: string | null;
}

export interface BulletinsLoadResult {
  ok: boolean;
  status?: number;
  message?: string;
  migrationRequired?: boolean;
  overridesMigrationRequired?: boolean;
  overridesMessage?: string;
  settingsMigrationRequired?: boolean;
  settingsMessage?: string;
  config: BulletinConfig;
  period: BulletinPeriodKey;
  academicYear: BulletinYear | null;
  classInfo: BulletinsClassInfo | null;
  rows: BulletinRow[];
  bulletins: BulletinPayload[];
  classStats: {
    effectif: number;
    moyenneClasse: number | null;
    plusForte: number | null;
    plusFaible: number | null;
  };
}

export interface LoadBulletinOptions {
  supabase: SupabaseClient;
  classId: string;
  academicYearId?: string | null;
  period?: string | null;
}

async function fetchYear(supabase: SupabaseClient, id: string): Promise<BulletinYear | null> {
  const { data } = await supabase.from('academic_years').select('id, name').eq('id', id).maybeSingle();
  return data ? { id: String(data.id), name: String(data.name) } : null;
}

async function resolveYear(
  supabase: SupabaseClient,
  requestedId: string | null | undefined,
  classYearId: string | null,
): Promise<BulletinYear | null> {
  for (const candidate of [requestedId, classYearId]) {
    if (candidate) {
      const year = await fetchYear(supabase, candidate);
      if (year) return year;
    }
  }
  const { data } = await supabase
    .from('academic_years')
    .select('id, name, is_active, start_date')
    .order('start_date', { ascending: false });
  const years = (data || []) as Array<{ id: string; name: string; is_active?: boolean }>;
  const active = years.find((year) => year.is_active) || years[0];
  return active ? { id: String(active.id), name: String(active.name) } : null;
}

/** Enseignant de chaque matière (class_assignments → users). */
async function loadProfessors(
  supabase: SupabaseClient,
  classId: string,
): Promise<Record<string, string>> {
  const { data, error } = await supabase
    .from('class_assignments')
    .select('subject, teacher_profiles ( users ( first_name, last_name ) )')
    .eq('class_id', classId);
  if (error || !Array.isArray(data)) return {};

  const assignments = data
    .map((row: any) => {
      const profile = Array.isArray(row.teacher_profiles) ? row.teacher_profiles[0] : row.teacher_profiles;
      const user = Array.isArray(profile?.users) ? profile.users[0] : profile?.users;
      const name = `${user?.first_name || ''} ${user?.last_name || ''}`.trim();
      return { subject: normalize(String(row.subject || '')), name };
    })
    .filter((row: { subject: string; name: string }) => row.subject && row.name);

  const result: Record<string, string> = {};
  for (const subject of BULLETIN_SUBJECTS) {
    const aliases = [subject.id, subject.name, ...(subject.aliases || [])].map(normalize);
    const match = assignments.find((assignment: { subject: string }) =>
      aliases.some((alias) => alias.length > 1 && (assignment.subject.includes(alias) || alias.includes(assignment.subject))),
    );
    if (match) result[subject.id] = match.name;
  }
  return result;
}

export interface LoadedBulletinSettings {
  config: BulletinConfig;
  migrationRequired: boolean;
  rowExists: boolean;
}

function asRecord<T>(value: unknown): Record<string, T> {
  if (!value) return {};
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, T>) : {};
    } catch {
      return {};
    }
  }
  return typeof value === 'object' ? (value as Record<string, T>) : {};
}

/** Configuration globale du bulletin (classe + année + période). */
export async function loadBulletinSettings(
  supabase: SupabaseClient,
  classId: string,
  academicYearId: string,
  period: string,
): Promise<LoadedBulletinSettings> {
  const defaultConfig: BulletinConfig = {
    ...DEFAULT_BULLETIN_CONFIG,
    subjectAppreciationModes: {},
    subjectAppreciations: {},
  };

  const { data, error } = await supabase
    .from('bulletin_settings')
    .select('*')
    .eq('class_id', classId)
    .eq('academic_year_id', academicYearId)
    .eq('period', period)
    .maybeSingle();

  if (error) {
    const missing = isMissingTableError(error) || isMissingColumnError(error);
    return { config: defaultConfig, migrationRequired: missing, rowExists: false };
  }
  if (!data) return { config: defaultConfig, migrationRequired: false, rowExists: false };

  const rawModes = asRecord<unknown>(data.subject_appreciation_modes);
  const subjectAppreciationModes: Record<string, AppreciationMode> = {};
  for (const [key, value] of Object.entries(rawModes)) {
    subjectAppreciationModes[key] = normaliseAppreciationMode(value);
  }

  const rawTexts = asRecord<unknown>(data.subject_appreciations);
  const subjectAppreciations: Record<string, string> = {};
  for (const [key, value] of Object.entries(rawTexts)) {
    const text = toText(value);
    if (text) subjectAppreciations[key] = text;
  }

  return {
    config: {
      defaultAppreciationMode: normaliseAppreciationMode(data.default_appreciation_mode),
      subjectAppreciationModes,
      subjectAppreciations,
      defaultDistinction: normaliseDistinction(data.default_distinction),
      generalAppreciationMode: normaliseAppreciationMode(data.general_appreciation_mode),
      generalAppreciation: toText(data.general_appreciation),
      lieuEdition: toText(data.lieu_edition),
      dateEdition: toText(data.date_edition),
    },
    migrationRequired: false,
    rowExists: true,
  };
}

/** Charge tout ce qu'il faut pour afficher / imprimer les bulletins d'une classe. */
export async function loadBulletinData(
  options: LoadBulletinOptions,
): Promise<BulletinsLoadResult> {
  const { supabase, classId } = options;
  const period = normalisePeriod(options.period);
  const emptyStats = { effectif: 0, moyenneClasse: null, plusForte: null, plusFaible: null };

  const fail = (status: number, message: string): BulletinsLoadResult => ({
    ok: false,
    status,
    message,
    period,
    academicYear: null,
    classInfo: null,
    config: { ...DEFAULT_BULLETIN_CONFIG, subjectAppreciationModes: {}, subjectAppreciations: {} },
    rows: [],
    bulletins: [],
    classStats: emptyStats,
  });

  const { data: classRow, error: classError } = await supabase
    .from('classes')
    .select('id, name, level, academic_year_id')
    .eq('id', classId)
    .maybeSingle();

  if (classError) return fail(400, classError.message);
  if (!classRow) return fail(404, 'Classe introuvable.');

  const classInfo: BulletinsClassInfo = {
    id: String(classRow.id),
    name: String(classRow.name),
    level: String(classRow.level ?? ''),
    academicYearId: classRow.academic_year_id ? String(classRow.academic_year_id) : null,
  };

  const academicYear = await resolveYear(supabase, options.academicYearId, classInfo.academicYearId);
  if (!academicYear) return fail(400, 'Année scolaire introuvable.');

  // --- Élèves inscrits dans la classe pour l'année ---
  const fetchEnrollments = (includeBirthPlace: boolean) => supabase
    .from('student_enrollments')
    .select(
      'student_id, status, students ( id, matricule, gender, date_of_birth, ' +
        (includeBirthPlace ? 'birth_place, ' : '') + 'status, users ( first_name, last_name ) )',
    )
    .eq('class_id', classId)
    .eq('academic_year_id', academicYear.id);
  let { data: enrollmentRows, error: enrollmentError } = await fetchEnrollments(true);
  // Keep the existing bulletin available while the additive migration is pending.
  if (enrollmentError && /birth_place/i.test(enrollmentError.message) &&
      ['42703', 'PGRST204'].includes(enrollmentError.code)) {
    ({ data: enrollmentRows, error: enrollmentError } = await fetchEnrollments(false));
  }

  if (enrollmentError) return fail(400, enrollmentError.message);

  const seen = new Set<string>();
  const students: BulletinStudentInput[] = [];
  for (const row of (enrollmentRows || []) as any[]) {
    const enrollmentStatus = String(row?.status ?? '').toLowerCase();
    if (enrollmentStatus && enrollmentStatus !== 'active') continue;
    const student = Array.isArray(row.students) ? row.students[0] : row.students;
    if (!student?.id || seen.has(student.id)) continue;
    seen.add(student.id);
    const user = Array.isArray(student.users) ? student.users[0] : student.users;
    students.push({
      id: String(student.id),
      matricule: student.matricule ? String(student.matricule) : null,
      firstName: String(user?.first_name ?? ''),
      lastName: String(user?.last_name ?? ''),
      gender: student.gender ? String(student.gender) : null,
      dateOfBirth: student.date_of_birth ? String(student.date_of_birth) : null,
      status: student.status ? String(student.status) : null,
      lieuNaissance: student.birth_place ? String(student.birth_place) : null,
    });
  }
  students.sort((a, b) =>
    `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`, 'fr', {
      sensitivity: 'base',
    }),
  );

  // --- Notes brutes du bulletin ---
  let migrationRequired = false;
  let overridesMigrationRequired = false;

  const GRADE_COLUMNS_FULL =
    'student_id, subject_id, inter1, inter2, inter3, dev, compo, professeur, appreciation, appreciation_mode';
  const GRADE_COLUMNS_BASE =
    'student_id, subject_id, inter1, inter2, inter3, dev, compo, professeur, appreciation';

  let gradeRows: any[] | null = null;
  let gradeError: unknown = null;
  {
    const primary = await supabase
      .from('bulletin_grades')
      .select(GRADE_COLUMNS_FULL)
      .eq('class_id', classId)
      .eq('academic_year_id', academicYear.id)
      .eq('period', period);
    gradeRows = primary.data as any[] | null;
    gradeError = primary.error;
    if (gradeError && isMissingColumnError(gradeError) && !isMissingTableError(gradeError)) {
      overridesMigrationRequired = true;
      const fallback = await supabase
        .from('bulletin_grades')
        .select(GRADE_COLUMNS_BASE)
        .eq('class_id', classId)
        .eq('academic_year_id', academicYear.id)
        .eq('period', period);
      gradeRows = fallback.data as any[] | null;
      gradeError = fallback.error;
    }
  }

  if (gradeError) {
    if (isMissingTableError(gradeError)) migrationRequired = true;
    else return fail(400, (gradeError as any).message);
  }

  // --- Vie scolaire du bulletin ---
  const SUMMARY_COLUMNS_FULL =
    'student_id, retards, absences, sanctions, observations, travail, conduite, assiduite, lieu_edition, date_edition, distinction, general_appreciation_mode, general_appreciation';
  const SUMMARY_COLUMNS_BASE =
    'student_id, retards, absences, sanctions, observations, travail, conduite, assiduite, lieu_edition, date_edition';

  let summaryRows: any[] | null = null;
  let summaryError: unknown = null;
  {
    const primary = await supabase
      .from('bulletin_summaries')
      .select(SUMMARY_COLUMNS_FULL)
      .eq('class_id', classId)
      .eq('academic_year_id', academicYear.id)
      .eq('period', period);
    summaryRows = primary.data as any[] | null;
    summaryError = primary.error;
    if (summaryError && isMissingColumnError(summaryError) && !isMissingTableError(summaryError)) {
      overridesMigrationRequired = true;
      const fallback = await supabase
        .from('bulletin_summaries')
        .select(SUMMARY_COLUMNS_BASE)
        .eq('class_id', classId)
        .eq('academic_year_id', academicYear.id)
        .eq('period', period);
      summaryRows = fallback.data as any[] | null;
      summaryError = fallback.error;
    }
  }

  if (summaryError) {
    if (isMissingTableError(summaryError)) migrationRequired = true;
    else return fail(400, (summaryError as any).message);
  }

  // --- Configuration globale du bulletin (classe + année + période) ---
  const settings = await loadBulletinSettings(supabase, classId, academicYear.id, period);

  const gradeInputs: BulletinGradeInput[] = ((gradeRows || []) as any[]).map((row) => ({
    studentId: String(row.student_id),
    subjectId: String(row.subject_id),
    inter1: toNote(row.inter1),
    inter2: toNote(row.inter2),
    inter3: toNote(row.inter3),
    dev: toNote(row.dev),
    compo: toNote(row.compo),
    professeur: toText(row.professeur),
    appreciation: toText(row.appreciation),
    appreciationMode:
      row.appreciation_mode === null || row.appreciation_mode === undefined
        ? 'inherit'
        : normaliseAppreciationChoice(row.appreciation_mode),
  }));

  const summaries: BulletinSummaryInput[] = ((summaryRows || []) as any[]).map((row) => ({
    studentId: String(row.student_id),
    retards: row.retards === null || row.retards === undefined ? null : Number(row.retards),
    absences: row.absences === null || row.absences === undefined ? null : Number(row.absences),
    sanctions: toText(row.sanctions),
    observations: toText(row.observations),
    travail: toText(row.travail),
    conduite: toText(row.conduite),
    assiduite: toText(row.assiduite),
    lieuEdition: toText(row.lieu_edition),
    dateEdition: toText(row.date_edition),
    distinction: normaliseDistinctionChoice(row.distinction),
    generalAppreciationMode:
      row.general_appreciation_mode === null || row.general_appreciation_mode === undefined
        ? 'inherit'
        : normaliseAppreciationChoice(row.general_appreciation_mode),
    generalAppreciation: toText(row.general_appreciation),
  }));

  const professorsBySubject = await loadProfessors(supabase, classId);

  const built = buildBulletinData({
    students,
    grades: gradeInputs,
    summaries,
    className: classInfo.name,
    academicYearName: academicYear.name,
    period,
    professorsBySubject,
    config: settings.config,
  });

  return {
    ok: true,
    migrationRequired,
    message: migrationRequired ? BULLETIN_MIGRATION_HINT : undefined,
    overridesMigrationRequired,
    overridesMessage: overridesMigrationRequired ? BULLETIN_OVERRIDES_MIGRATION_HINT : undefined,
    settingsMigrationRequired: settings.migrationRequired,
    settingsMessage: settings.migrationRequired ? BULLETIN_SETTINGS_MIGRATION_HINT : undefined,
    config: settings.config,
    period,
    academicYear,
    classInfo,
    rows: built.rows,
    bulletins: built.bulletins,
    classStats: built.classStats,
  };
}

/** Valeurs brutes (édition admin) d'un élève, toutes matières remplies. */
export function emptyGradesBySubject(): Record<string, { inter1: null; inter2: null; inter3: null; dev: null; compo: null; professeur: null; appreciation: null; appreciationMode: 'inherit' }> {
  const result: Record<string, any> = {};
  for (const subject of BULLETIN_SUBJECTS) result[subject.id] = { ...EMPTY_GRADE_VALUES };
  return result;
}

