import type { SupabaseClient } from '@supabase/supabase-js';

// ============================================================
// AL-BAYAAN — Numéro d'ID du personnel
//
// Format : ALBYN-TCHR-001, ALBYN-TCHR-002, … (3 chiffres, tirets)
//   * le numéro suivant = premier numéro libre (013, 014, …) ;
//   * jamais de doublon (colonne `teacher_profiles.id_number` UNIQUE) ;
//   * attribué automatiquement à la création / à l'ouverture de la
//     carte s'il manque, et modifiable à la main par l'administration.
//
// L'ancien format (ALBYN/TCHR/25/02) est converti par
// `legacyStaffIdToNew()` et par la migration 35.
// ============================================================

export const STAFF_ID_PREFIX = 'ALBYN-TCHR-';

const STAFF_ID_PATTERN = /^ALBYN-TCHR-(\d{3,})$/;
const LEGACY_STAFF_ID_PATTERN = /^ALBYN\/TCHR\/(?:\d{2}\/)?(\d+)$/;

export function buildStaffIdNumber(sequence: number): string {
  return `${STAFF_ID_PREFIX}${String(sequence).padStart(3, '0')}`;
}

export function isStaffIdNumber(value: unknown): boolean {
  return STAFF_ID_PATTERN.test(String(value ?? '').trim());
}

/** Numéro de séquence d'un ID (`ALBYN-TCHR-012` → 12), ou null. */
export function staffIdSequence(idNumber: string | null | undefined): number | null {
  const match = String(idNumber ?? '')
    .trim()
    .match(STAFF_ID_PATTERN);
  return match ? Number(match[1]) : null;
}

/** Ancien format → nouveau : `ALBYN/TCHR/25/02` → `ALBYN-TCHR-002`. */
export function legacyStaffIdToNew(legacyId: string | null | undefined): string | null {
  const raw = String(legacyId ?? '').trim();
  if (!raw) return null;
  if (isStaffIdNumber(raw)) return raw;

  const match = raw.match(LEGACY_STAFF_ID_PATTERN);
  if (!match) return null;

  const sequence = Number(match[1]);
  if (!Number.isFinite(sequence) || sequence <= 0) return null;
  return buildStaffIdNumber(sequence);
}

/** Numéros déjà pris (« ALBYN-TCHR-001 » → 1). */
export async function usedStaffIdNumbers(supabase: SupabaseClient): Promise<Set<number>> {
  const { data } = await supabase
    .from('teacher_profiles')
    .select('id_number')
    .like('id_number', `${STAFF_ID_PREFIX}%`);

  const used = new Set<number>();
  for (const row of (data || []) as any[]) {
    const sequence = staffIdSequence(row.id_number);
    if (sequence) used.add(sequence);
  }
  return used;
}

/** Prochain numéro libre (013 si 001…012 sont utilisés). */
export async function nextStaffIdNumber(supabase: SupabaseClient): Promise<string> {
  const used = await usedStaffIdNumbers(supabase);
  let sequence = 1;
  while (used.has(sequence)) sequence += 1;
  return buildStaffIdNumber(sequence);
}

/** Vrai si un numéro d'ID est déjà utilisé par un autre profil. */
export async function staffIdNumberTaken(
  supabase: SupabaseClient,
  idNumber: string,
  exceptProfileId?: string,
): Promise<boolean> {
  let query = supabase.from('teacher_profiles').select('id').eq('id_number', idNumber);
  if (exceptProfileId) query = query.neq('id', exceptProfileId);
  const { data } = await query.limit(1);
  return Boolean(data && data.length > 0);
}

/**
 * Attribue un numéro d'ID à un profil qui n'en a pas encore.
 * Idempotent : si le profil possède déjà un numéro, il est conservé.
 */
export async function ensureStaffIdNumber(
  supabase: SupabaseClient,
  profileId: string,
): Promise<{ idNumber: string | null; assigned: boolean }> {
  const { data: profile, error } = await supabase
    .from('teacher_profiles')
    .select('id, id_number')
    .eq('id', profileId)
    .maybeSingle();

  if (error || !profile) return { idNumber: null, assigned: false };

  const current = String(profile.id_number ?? '').trim();
  if (current) return { idNumber: current, assigned: false };

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = await nextStaffIdNumber(supabase);

    const { data: updated, error: updateError } = await supabase
      .from('teacher_profiles')
      .update({ id_number: candidate, updated_at: new Date().toISOString() })
      .eq('id', profileId)
      .is('id_number', null)
      .select('id, id_number')
      .maybeSingle();

    if (!updateError && updated?.id_number) {
      return { idNumber: String(updated.id_number), assigned: true };
    }

    // 23505 = violation d'unicité : un autre profil vient de prendre ce numéro.
    if (updateError && (updateError as { code?: string }).code !== '23505') {
      return { idNumber: null, assigned: false };
    }

    // Un autre processus a rempli le champ entre-temps : on relit.
    const { data: reread } = await supabase
      .from('teacher_profiles')
      .select('id_number')
      .eq('id', profileId)
      .maybeSingle();
    const rereadValue = String(reread?.id_number ?? '').trim();
    if (rereadValue) return { idNumber: rereadValue, assigned: false };
  }

  return { idNumber: null, assigned: false };
}
