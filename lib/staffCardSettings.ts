import type { SupabaseClient } from '@supabase/supabase-js';

// ============================================================
// AL-BAYAAN — Réglages du verso des cartes d'identité
//
// Le verso affichait « Academic Year: 2026–2027 » et
// « Expires on: September 30, 2027 » directement dans l'image.
// Ces deux textes sont désormais retirés du fond et rendus à
// partir de ces réglages (modifiables par l'administration), pour
// ne plus avoir à refaire l'image chaque année.
// ============================================================

export interface StaffCardSettings {
  /** Libellé imprimé : « 2026–2027 » */
  academicYearLabel: string;
  /** Date d'expiration imprimée (ISO, AAAA-MM-JJ) */
  expiresOn: string;
  /** Année de la série du numéro d'ID (2 chiffres) : « 25 » */
  idYearSuffix: string;
  /** true si les valeurs proviennent de la table staff_card_settings */
  persisted: boolean;
}

/** Valeur neutre : aucune ligne de texte n'est alors imprimée sur le verso. */
export const EMPTY_STAFF_CARD_SETTINGS: StaffCardSettings = {
  academicYearLabel: '',
  expiresOn: '',
  idYearSuffix: '',
  persisted: false,
};

const MONTHS_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** « 2026-2027 » → « 2026–2027 » (tiret demi-cadratin, comme le modèle). */
export function formatAcademicYearLabel(name?: string | null): string {
  const raw = String(name ?? '').trim();
  if (!raw) return '';
  const match = raw.match(/^(\d{4})\s*[-–—/]\s*(\d{4})$/);
  if (match) return `${match[1]}–${match[2]}`;
  return raw.replace(/\s*-\s*/g, '–');
}

/** Année scolaire par défaut (règle de la rentrée de septembre). */
export function defaultAcademicYearLabel(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const startYear = month >= 8 ? year : year - 1;
  return `${startYear}–${startYear + 1}`;
}

/** « 2026–2027 » → « 2027-09-30 » (30 septembre de la 2e année). */
export function defaultExpiresOn(academicYearLabel: string): string {
  const match = String(academicYearLabel).match(/(\d{4})\D+(\d{4})/);
  const endYear = match ? Number(match[2]) : new Date().getFullYear() + 1;
  return `${endYear}-09-30`;
}

/** « 2027-09-30 » → « September 30, 2027 » (texte imprimé). */
export function formatExpiryLabel(iso: string | null | undefined): string {
  const match = String(iso ?? '')
    .slice(0, 10)
    .match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return '';
  const [, year, month, day] = match;
  const monthIndex = Number(month) - 1;
  if (monthIndex < 0 || monthIndex > 11) return '';
  return `${MONTHS_EN[monthIndex]} ${Number(day)}, ${year}`;
}

/** Normalise un suffixe d'année de série (« 25 », « 2025 » → « 25 »). */
export function normaliseIdYearSuffix(value: unknown): string | null {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (!digits) return null;
  const suffix = digits.length >= 2 ? digits.slice(-2) : digits.padStart(2, '0');
  return suffix;
}

/** Deux derniers chiffres d'une année scolaire (« 2025-2026 » → « 25 »). */
export function yearSuffixFromAcademicYear(name?: string | null): string | null {
  const match = String(name ?? '').match(/(\d{4})/);
  return match ? match[1].slice(-2) : null;
}

export function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/**
 * Réglages effectifs : valeurs enregistrées > déduites de la base.
 * Tolère l'absence de la table `staff_card_settings` (migration non
 * encore appliquée) en retombant sur des valeurs calculées.
 */
export async function resolveStaffCardSettings(
  supabase: SupabaseClient,
): Promise<StaffCardSettings> {
  // 1. Année scolaire active (sinon la plus récente).
  const { data: activeYear } = await supabase
    .from('academic_years')
    .select('name, start_date, is_active')
    .eq('is_active', true)
    .maybeSingle();

  let academicName: string | null = activeYear?.name ?? null;
  if (!academicName) {
    const { data: latest } = await supabase
      .from('academic_years')
      .select('name')
      .order('start_date', { ascending: false })
      .limit(1)
      .maybeSingle();
    academicName = latest?.name ?? null;
  }

  // 2. Série d'ID en cours : le suffixe le plus élevé déjà utilisé.
  const { data: idRows } = await supabase
    .from('teacher_profiles')
    .select('id_number')
    .not('id_number', 'is', null);

  const suffixes = (idRows || [])
    .map((row: any) => String(row.id_number ?? '').match(/^ALBYN\/TCHR\/(\d{2})\//)?.[1])
    .filter((value: string | undefined): value is string => Boolean(value));

  const seriesSuffix =
    suffixes.sort().pop() ||
    yearSuffixFromAcademicYear(academicName) ||
    String(new Date().getFullYear()).slice(-2);

  // 3. Réglages enregistrés (table optionnelle).
  let stored: any = null;
  const { data: settingsRow, error: settingsError } = await supabase
    .from('staff_card_settings')
    .select('academic_year_label, expires_on, id_year_suffix')
    .eq('id', 'global')
    .maybeSingle();

  if (!settingsError) stored = settingsRow;

  const academicYearLabel =
    formatAcademicYearLabel(stored?.academic_year_label) ||
    formatAcademicYearLabel(academicName) ||
    defaultAcademicYearLabel();

  return {
    academicYearLabel,
    expiresOn:
      (isIsoDate(stored?.expires_on) ? stored.expires_on : null) ||
      defaultExpiresOn(academicYearLabel),
    idYearSuffix: normaliseIdYearSuffix(stored?.id_year_suffix) || seriesSuffix,
    persisted: Boolean(stored),
  };
}
