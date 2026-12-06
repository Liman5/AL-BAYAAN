import type { SupabaseClient } from '@supabase/supabase-js';
import { resolveStaffCardSettings } from '@/lib/staffCardSettings';

// ============================================================
// AL-BAYAAN — Numéro d'ID du personnel
//
// Format : ALBYN/TCHR/<AA>/<NN>
//   <AA> = année de la série (2 chiffres, « 25 »)
//   <NN> = premier numéro libre sur 2 chiffres (« 13 » après 01…12)
//
// Le numéro est attribué automatiquement à la création du profil et,
// en secours, à l'ouverture de la carte s'il manque. La colonne
// `teacher_profiles.id_number` est UNIQUE : en cas de collision
// (deux créations simultanées) on réessaie avec le numéro suivant.
// Le numéro reste modifiable à la main par l'administration.
// ============================================================

export const STAFF_ID_PREFIX = 'ALBYN/TCHR';

export function staffIdYearSuffixFromNumber(idNumber: string | null | undefined): string | null {
  return String(idNumber ?? '').match(/^ALBYN\/TCHR\/(\d{2})\//)?.[1] ?? null;
}

export function buildStaffIdNumber(yearSuffix: string, sequence: number): string {
  return `${STAFF_ID_PREFIX}/${yearSuffix}/${String(sequence).padStart(2, '0')}`;
}

/** Numéros déjà pris pour une année de série donnée. */
export async function usedStaffIdNumbers(
  supabase: SupabaseClient,
  yearSuffix: string,
): Promise<Set<number>> {
  const { data } = await supabase
    .from('teacher_profiles')
    .select('id_number')
    .like('id_number', `${STAFF_ID_PREFIX}/${yearSuffix}/%`);

  const used = new Set<number>();
  for (const row of (data || []) as any[]) {
    const match = String(row.id_number ?? '').match(
      new RegExp(`^${STAFF_ID_PREFIX}/${yearSuffix}/(\\d+)$`),
    );
    if (match) used.add(Number(match[1]));
  }
  return used;
}

/** Prochain numéro libre (13 si 01…12 sont utilisés). */
export async function nextStaffIdNumber(
  supabase: SupabaseClient,
  options?: { yearSuffix?: string },
): Promise<string> {
  const yearSuffix =
    options?.yearSuffix || (await resolveStaffCardSettings(supabase)).idYearSuffix;

  const used = await usedStaffIdNumbers(supabase, yearSuffix);
  let sequence = 1;
  while (used.has(sequence)) sequence += 1;

  return buildStaffIdNumber(yearSuffix, sequence);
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
