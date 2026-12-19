import type { SupabaseClient } from '@supabase/supabase-js';
import type { ScannerSchedule } from './scannerSessionSchedules';

// ============================================================
// AL-BAYAAN — Configuration scanner + chargement des élèves
// destinés à un terminal de présence.
//
// Ce module est la SEULE source de vérité pour :
//   - les paramètres du scanner (mode confidentialité inclus) ;
//   - la liste des élèves synchronisables (champs minimaux) ;
//   - la résolution de l'établissement d'un terminal.
//
// Il ne renvoie JAMAIS : téléphone, adresse, informations
// parentales, données médicales ou financières.
// ============================================================

export interface ScannerSettingsRow {
  school_id: string;
  show_photo: boolean;
  show_matricule: boolean;
  show_class_name: boolean;
  show_school_name: boolean;
  show_time: boolean;
  attendance_start_time: string;
  late_after_time: string;
  session: string;
  session_schedules?: ScannerSchedule | null;
  timezone: string;
  notify_parents: boolean;
  sync_photos: boolean;
  offline_grace_days: number;
  config_version: number;
  updated_at: string;
}

/** Champs strictement nécessaires au terminal (aucune PII inutile). */
const LEGACY_SCANNER_SETTINGS_COLUMNS =
  'school_id, show_photo, show_matricule, show_class_name, show_school_name, show_time, ' +
  'attendance_start_time, late_after_time, session, timezone, notify_parents, sync_photos, ' +
  'offline_grace_days, config_version, updated_at';
export const SCANNER_SETTINGS_COLUMNS = LEGACY_SCANNER_SETTINGS_COLUMNS + ', session_schedules';

/**
 * Détermine l'établissement effectif d'un terminal.
 *
 * - Si le terminal est rattaché à une école → cette école.
 * - Sinon, si l'installation ne contient qu'une seule école,
 *   elle est utilisée (déploiement mono-établissement).
 * - Sinon → `null` (le terminal doit être rattaché par l'admin).
 */
export async function resolveTerminalSchoolId(
  supabase: SupabaseClient,
  terminalSchoolId: string | null,
): Promise<string | null> {
  if (terminalSchoolId) return terminalSchoolId;

  const { data } = await supabase
    .from('schools')
    .select('id')
    .order('created_at', { ascending: true })
    .limit(2);

  if (data && data.length === 1) return data[0].id as string;
  return null;
}

/** Lit (ou crée) la configuration scanner de l'établissement. */
export async function getScannerSettings(
  supabase: SupabaseClient,
  schoolId: string | null,
): Promise<ScannerSettingsRow | null> {
  if (!schoolId) return null;

  const read = (columns: string) => supabase.from('scanner_settings').select(columns)
    .eq('school_id', schoolId).maybeSingle();
  let columns = SCANNER_SETTINGS_COLUMNS;
  let current = await read(columns);
  // Keep already-paired terminals working while the school applies migration 43.
  if (current.error?.code === '42703' || current.error?.code === 'PGRST204') {
    columns = LEGACY_SCANNER_SETTINGS_COLUMNS;
    current = await read(columns);
  }
  if (current.error) return null;
  if (current.data) return current.data as unknown as ScannerSettingsRow;

  const { data: created, error } = await supabase
    .from('scanner_settings')
    .insert({ school_id: schoolId })
    .select(columns)
    .maybeSingle();
  if (error?.code === '23505') {
    const again = await read(columns);
    return again.data as unknown as ScannerSettingsRow | null;
  }
  return !error && created ? created as unknown as ScannerSettingsRow : null;
}

/** Rend une URL de photo exploitable par le terminal (absolue si possible). */
export function absolutePhotoUrl(
  raw: string | null | undefined,
  origin?: string | null,
): string | null {
  const value = String(raw ?? '').trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value) || value.startsWith('data:')) return value;
  if (!origin) return value;
  const base = origin.replace(/\/+$/, '');
  return `${base}${value.startsWith('/') ? '' : '/'}${value}`;
}

export interface TerminalStudentPayload {
  studentCode: string;
  studentUuid: string;
  firstName: string;
  lastName: string;
  classId: string | null;
  className: string;
  photoRemoteUrl: string | null;
  qrToken: string;
  isActive: boolean;
  badgeRevoked: boolean;
  updatedAt: string;
}

interface StudentRow {
  id: string;
  matricule: string;
  status: string | null;
  photo_url: string | null;
  school_id: string | null;
  updated_at: string | null;
  users?: { first_name?: string | null; last_name?: string | null } | null;
  student_enrollments?: any[] | null;
}

const STUDENT_SELECT =
  'id, matricule, status, photo_url, school_id, updated_at, ' +
  'users (first_name, last_name), ' +
  'student_enrollments (class_id, status, academic_year_id, classes (id, name, academic_year_id))';

/** Classe active retenue pour un élève (la plus récente). */
function pickEnrollment(student: StudentRow): any {
  const enrollments = (student.student_enrollments || []).filter(
    (enrollment: any) => enrollment && enrollment.class_id,
  );
  if (enrollments.length === 0) return null;
  const active = enrollments.filter(
    (enrollment: any) => (enrollment.status || 'active') === 'active',
  );
  return (active.length > 0 ? active : enrollments)[0];
}

export interface StudentsLoadResult {
  students: TerminalStudentPayload[];
  removedStudentCodes: string[];
  truncated: boolean;
}

/**
 * Charge les élèves synchronisables d'un établissement.
 *
 * @param since Curseur ISO pour une synchronisation incrémentale.
 *              `null`/absent → synchronisation complète.
 *
 * Le terminal reçoit des champs minimaux ; les élèves sans badge
 * actif sont renvoyés avec `badgeRevoked: true` afin que le
 * scanner refuse leur QR (aucun token n'est alors transmis).
 */
export async function loadStudentsForTerminal(
  supabase: SupabaseClient,
  schoolId: string,
  options: { since?: string | null; maxStudents?: number } = {},
): Promise<StudentsLoadResult> {
  const maxStudents = options.maxStudents ?? 5000;
  const since = options.since || null;

  let studentIds: string[] | null = null;

  if (since) {
    const changed = new Set<string>();

    const { data: changedStudents } = await supabase
      .from('students')
      .select('id')
      .eq('school_id', schoolId)
      .gte('updated_at', since);
    (changedStudents || []).forEach((row: any) => changed.add(row.id));

    const { data: changedBadges } = await supabase
      .from('student_badges')
      .select('student_id')
      .gte('updated_at', since);
    (changedBadges || []).forEach((row: any) => row.student_id && changed.add(row.student_id));

    const { data: changedEnrollments } = await supabase
      .from('student_enrollments')
      .select('student_id')
      .gte('created_at', since);
    (changedEnrollments || []).forEach((row: any) => row.student_id && changed.add(row.student_id));

    studentIds = Array.from(changed);
    if (studentIds.length === 0) {
      const removed = await loadRemovedStudentCodes(supabase, schoolId, since);
      return { students: [], removedStudentCodes: removed, truncated: false };
    }
  }

  const rows: StudentRow[] = [];
  const pageSize = 200;
  let from = 0;
  let truncated = false;

  while (true) {
    let query = supabase
      .from('students')
      .select(STUDENT_SELECT)
      .or(`school_id.eq.${schoolId},school_id.is.null`)
      .order('updated_at', { ascending: true })
      .range(from, from + pageSize - 1);

    if (studentIds) query = query.in('id', studentIds);

    const { data, error } = await query;
    if (error || !data || data.length === 0) break;

    rows.push(...(data as unknown as StudentRow[]));
    if (data.length < pageSize) break;

    from += pageSize;
    if (rows.length >= maxStudents) {
      truncated = true;
      break;
    }
  }

  // Badges actifs (et révoqués) des élèves concernés.
  const studentDbIds = rows.map((row) => row.id);
  const badgeByStudent = new Map<string, string>();
  const revokedStudents = new Set<string>();

  if (studentDbIds.length > 0) {
    const chunkSize = 150;
    for (let i = 0; i < studentDbIds.length; i += chunkSize) {
      const chunk = studentDbIds.slice(i, i + chunkSize);

      const { data: activeBadges } = await supabase
        .from('student_badges')
        .select('student_id, token')
        .in('student_id', chunk)
        .eq('status', 'active');
      (activeBadges || []).forEach((badge: any) => {
        if (badge.token) badgeByStudent.set(badge.student_id, badge.token);
      });

      const { data: revokedBadges } = await supabase
        .from('student_badges')
        .select('student_id')
        .in('student_id', chunk)
        .eq('status', 'revoked');
      (revokedBadges || []).forEach((badge: any) => revokedStudents.add(badge.student_id));
    }
  }

  const students: TerminalStudentPayload[] = [];

  for (const row of rows) {
    const enrollment = pickEnrollment(row);
    const activeBadge = badgeByStudent.get(row.id) || null;
    const base = {
      studentCode: row.matricule,
      studentUuid: row.id,
      firstName: row.users?.first_name || '',
      lastName: row.users?.last_name || '',
      classId: enrollment?.class_id || null,
      className: enrollment?.classes?.name || '',
      updatedAt: row.updated_at || new Date().toISOString(),
    };

    if (activeBadge) {
      students.push({
        ...base,
        photoRemoteUrl: row.photo_url || null,
        qrToken: activeBadge,
        isActive: (row.status || 'active') === 'active',
        badgeRevoked: false,
      });
      continue;
    }

    // Badge révoqué sans renouvellement : le terminal doit refuser le QR
    // même s'il possède encore l'ancien token en cache.
    if (revokedStudents.has(row.id)) {
      students.push({
        ...base,
        photoRemoteUrl: null,
        qrToken: '',
        isActive: false,
        badgeRevoked: true,
      });
    }
    // Élève sans badge : simplement absent de la synchronisation
    // (il reste visible dans l'admin pour générer son badge).
  }

  const removedStudentCodes = await loadRemovedStudentCodes(supabase, schoolId, since);

  return { students, removedStudentCodes, truncated };
}

/**
 * Matricules des élèves qui ne doivent plus être scannés :
 * statut non actif (transféré, radié, diplômé, inactif, en attente).
 */
async function loadRemovedStudentCodes(
  supabase: SupabaseClient,
  schoolId: string,
  since: string | null,
): Promise<string[]> {
  let query = supabase
    .from('students')
    .select('matricule, status, updated_at')
    .or(`school_id.eq.${schoolId},school_id.is.null`)
    .neq('status', 'active');

  if (since) query = query.gte('updated_at', since);

  const { data } = await query;
  return (data || []).map((row: any) => row.matricule).filter(Boolean);
}

// ============================================================
// PERSONNEL (enseignants + administration)
// ============================================================

export interface TerminalStaffPayload {
  staffCode: string;
  staffUuid: string;
  firstName: string;
  lastName: string;
  staffType: 'teacher' | 'admin';
  roleLabel: string;
  photoRemoteUrl: string | null;
  qrToken: string;
  isActive: boolean;
  badgeRevoked: boolean;
  updatedAt: string;
}

export interface StaffLoadResult {
  staff: TerminalStaffPayload[];
  removedStaffCodes: string[];
}

/**
 * Charge les membres du personnel disposant d'un badge actif.
 *
 * Le matricule (`teacher_profiles.matricule` ou `admins.matricule`) sert
 * d'identifiant côté terminal ; `staffUuid` est le `users.id`.
 * Aucune donnée sensible (téléphone, adresse, salaire) n'est transmise.
 */
export async function loadStaffForTerminal(
  supabase: SupabaseClient,
  schoolId: string,
  options?: { origin?: string | null },
): Promise<StaffLoadResult> {
  const staff: TerminalStaffPayload[] = [];
  const removedStaffCodes: string[] = [];

  const { data: teachers } = await supabase
    .from('teacher_profiles')
    .select(
      'id, matricule, status, subjects, user_id, school_id, photo_url, users (first_name, last_name, avatar_url)',
    )
    .or(`school_id.eq.${schoolId},school_id.is.null`);

  const { data: admins } = await supabase
    .from('admins')
    .select(
      'id, matricule, admin_level, user_id, school_id, users (first_name, last_name, avatar_url)',
    )
    .or(`school_id.eq.${schoolId},school_id.is.null`);

  const people: Array<{
    userId: string;
    matricule: string;
    firstName: string;
    lastName: string;
    staffType: 'teacher' | 'admin';
    roleLabel: string;
    photoUrl: string | null;
    active: boolean;
  }> = [];

  for (const row of (teachers || []) as any[]) {
    people.push({
      userId: row.user_id,
      matricule: row.matricule || '',
      firstName: row.users?.first_name || '',
      lastName: row.users?.last_name || '',
      staffType: 'teacher',
      roleLabel:
        Array.isArray(row.subjects) && row.subjects.length > 0
          ? `Enseignant · ${row.subjects.slice(0, 2).join(', ')}`
          : 'Enseignant',
      // Photo de la carte d'identité (ou avatar du compte).
      photoUrl: row.photo_url || row.users?.avatar_url || null,
      active: (row.status || 'active') === 'active',
    });
  }

  for (const row of (admins || []) as any[]) {
    people.push({
      userId: row.user_id,
      matricule: row.matricule || '',
      firstName: row.users?.first_name || '',
      lastName: row.users?.last_name || '',
      staffType: 'admin',
      roleLabel:
        row.admin_level === 'super_admin' ? 'Direction · Super admin' : 'Administration',
      photoUrl: row.users?.avatar_url || null,
      active: true,
    });
  }

  const userIds = people.map((person) => person.userId).filter(Boolean);
  const badgeByUser = new Map<string, string>();
  const revokedUsers = new Set<string>();

  if (userIds.length > 0) {
    const chunkSize = 150;
    for (let i = 0; i < userIds.length; i += chunkSize) {
      const chunk = userIds.slice(i, i + chunkSize);

      const { data: activeBadges } = await supabase
        .from('staff_badges')
        .select('user_id, token')
        .in('user_id', chunk)
        .eq('status', 'active');
      for (const badge of (activeBadges || []) as any[]) {
        if (badge.token) badgeByUser.set(badge.user_id, badge.token);
      }

      const { data: revokedBadges } = await supabase
        .from('staff_badges')
        .select('user_id')
        .in('user_id', chunk)
        .eq('status', 'revoked');
      for (const badge of (revokedBadges || []) as any[]) revokedUsers.add(badge.user_id);
    }
  }

  for (const person of people) {
    if (!person.matricule) continue;

    const token = badgeByUser.get(person.userId) || null;
    if (token) {
      staff.push({
        staffCode: person.matricule,
        staffUuid: person.userId,
        firstName: person.firstName,
        lastName: person.lastName,
        staffType: person.staffType,
        roleLabel: person.roleLabel,
        photoRemoteUrl: absolutePhotoUrl(person.photoUrl, options?.origin),
        qrToken: token,
        isActive: person.active,
        badgeRevoked: false,
        updatedAt: new Date().toISOString(),
      });
      continue;
    }

    if (revokedUsers.has(person.userId)) {
      staff.push({
        staffCode: person.matricule,
        staffUuid: person.userId,
        firstName: person.firstName,
        lastName: person.lastName,
        staffType: person.staffType,
        roleLabel: person.roleLabel,
        photoRemoteUrl: absolutePhotoUrl(person.photoUrl, options?.origin),
        qrToken: '',
        isActive: false,
        badgeRevoked: true,
        updatedAt: new Date().toISOString(),
      });
      continue;
    }

    if (!person.active) {
      removedStaffCodes.push(person.matricule);
    }
  }

  return { staff, removedStaffCodes };
}

