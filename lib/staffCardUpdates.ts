import type { SupabaseClient } from '@supabase/supabase-js';
import { normaliseGender, normalisePhotoBox, normaliseRole } from '@/lib/staffCards';

// ============================================================
// AL-BAYAAN — Mise à jour d'une carte d'identité du personnel
//
// Logique commune aux routes :
//   * /api/admin/staff-cards  (administration : tous les champs)
//   * /api/teacher/id-card    (enseignant : ses propres informations)
//
// Les informations importées restent MODIFIABLES : aucune valeur
// n'est figée côté serveur.
// ============================================================

export interface StaffCardUpdateOptions {
  supabase: SupabaseClient;
  profileId: string;
  body: Record<string, unknown>;
  /** true = administration (numéro d'ID + rôle modifiables). */
  allowIdentity: boolean;
}

export type StaffCardUpdateResult =
  | { ok: true }
  | { ok: false; status: number; message: string };

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export async function applyStaffCardUpdates({
  supabase,
  profileId,
  body,
  allowIdentity,
}: StaffCardUpdateOptions): Promise<StaffCardUpdateResult> {
  const { data: current, error: currentError } = await supabase
    .from('teacher_profiles')
    .select('id, user_id, matricule, id_number')
    .eq('id', profileId)
    .maybeSingle();

  if (currentError) {
    return { ok: false, status: 400, message: currentError.message };
  }
  if (!current) {
    return { ok: false, status: 404, message: 'Profil du personnel introuvable.' };
  }

  const userUpdates: Record<string, unknown> = {};
  const profileUpdates: Record<string, unknown> = {};

  if ('firstName' in body) userUpdates.first_name = text(body.firstName);
  if ('lastName' in body) userUpdates.last_name = text(body.lastName);
  if ('phone' in body) userUpdates.phone = text(body.phone) || null;

  if ('photoUrl' in body) {
    const photoUrl = text(body.photoUrl);
    const allowed = !photoUrl || photoUrl.startsWith('/') || /^https?:\/\//i.test(photoUrl);
    if (!allowed) {
      return { ok: false, status: 400, message: 'Adresse de photo invalide.' };
    }
    profileUpdates.photo_url = photoUrl || null;
    userUpdates.avatar_url = photoUrl || null;
  }

  if ('dateOfBirth' in body) {
    const raw = text(body.dateOfBirth);
    if (raw && !/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      return {
        ok: false,
        status: 400,
        message: 'Date de naissance invalide (format AAAA-MM-JJ attendu).',
      };
    }
    profileUpdates.date_of_birth = raw || null;
  }

  if ('gender' in body) profileUpdates.gender = normaliseGender(body.gender);
  if ('profession' in body) profileUpdates.profession = text(body.profession) || null;
  if ('address' in body) profileUpdates.address = text(body.address) || null;

  if ('photoBox' in body) {
    if (body.photoBox === null) {
      profileUpdates.photo_box = null;
    } else {
      const box = normalisePhotoBox(body.photoBox);
      if (!box) {
        return {
          ok: false,
          status: 400,
          message: 'Cadre de la photo invalide (4 nombres attendus).',
        };
      }
      profileUpdates.photo_box = box;
    }
  }

  if (allowIdentity) {
    // L'e-mail sert d'identifiant de connexion : réservé à l'administration
    // (les personnes importées sont créées sans e-mail réel).
    if ('email' in body) {
      const email = text(body.email).toLowerCase();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        return { ok: false, status: 400, message: 'Adresse e-mail invalide.' };
      }

      const { data: duplicate } = await supabase
        .from('users')
        .select('id')
        .eq('email', email)
        .neq('id', current.user_id ?? '')
        .maybeSingle();

      if (duplicate) {
        return {
          ok: false,
          status: 409,
          message: 'Cet e-mail est déjà utilisé par un autre compte.',
        };
      }

      userUpdates.email = email;
    }

    if ('role' in body) profileUpdates.staff_role = normaliseRole(body.role);

    if ('idNumber' in body) {
      const idNumber = text(body.idNumber) || null;

      if (idNumber) {
        const { data: duplicate } = await supabase
          .from('teacher_profiles')
          .select('id')
          .eq('id_number', idNumber)
          .neq('id', profileId)
          .maybeSingle();

        if (duplicate) {
          return {
            ok: false,
            status: 409,
            message: `Le numéro d’ID « ${idNumber} » est déjà utilisé.`,
          };
        }
      }

      profileUpdates.id_number = idNumber;

      // Les profils importés utilisent leur numéro d'ID comme matricule :
      // on garde les deux synchronisés sans toucher aux matricules générés
      // par la plateforme (ALB-T-…).
      if (idNumber && current.id_number && current.matricule === current.id_number) {
        profileUpdates.matricule = idNumber;
      }
    }
  }

  const now = new Date().toISOString();

  if (Object.keys(profileUpdates).length > 0) {
    profileUpdates.updated_at = now;
    const { error } = await supabase
      .from('teacher_profiles')
      .update(profileUpdates)
      .eq('id', profileId);

    if (error) {
      if ((error as { code?: string }).code === '23505') {
        return {
          ok: false,
          status: 409,
          message: 'Ce numéro d’ID (ou matricule) est déjà utilisé.',
        };
      }
      return { ok: false, status: 400, message: error.message };
    }
  }

  if (Object.keys(userUpdates).length > 0 && current.user_id) {
    userUpdates.updated_at = now;
    const { error } = await supabase.from('users').update(userUpdates).eq('id', current.user_id);
    if (error) {
      return { ok: false, status: 400, message: error.message };
    }
  }

  return { ok: true };
}
