import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminGuard';
import { getAdminClient } from '@/lib/terminalAuth';
import { applyStaffCardUpdates } from '@/lib/staffCardUpdates';
import {
  STAFF_CARD_COLUMNS,
  mapStaffCardRow,
  staffCardMigrationError as migrationError,
} from '@/lib/staffCards';

// ============================================================
// API — Cartes d'identité du personnel (administration)
//
// GET   → toutes les personnes (l'administration voit toutes les cartes)
// PATCH → modification d'une personne : nom, date de naissance, sexe,
//         profession, adresse, téléphone, numéro d'ID, rôle, photo,
//         cadre de la photo.
//
// Accès : clé service_role + garde administrateur (profil `admins`).
// ============================================================

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function loadPerson(supabase: ReturnType<typeof getAdminClient>, profileId: string) {
  const { data, error } = await supabase
    .from('teacher_profiles')
    .select(STAFF_CARD_COLUMNS)
    .eq('id', profileId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? mapStaffCardRow(data) : null;
}

export async function GET() {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  try {
    const supabase = getAdminClient();

    let query = supabase.from('teacher_profiles').select(STAFF_CARD_COLUMNS);
    if (guard.admin.schoolId) {
      query = query.or(`school_id.eq.${guard.admin.schoolId},school_id.is.null`);
    }

    const { data, error } = await query;

    if (error) {
      return NextResponse.json(
        { success: false, message: migrationError(error.message) || error.message },
        { status: 400 },
      );
    }

    const people = (data || []).map(mapStaffCardRow).sort((a, b) => {
      const left = a.idNumber || '';
      const right = b.idNumber || '';
      if (left && right) return left.localeCompare(right);
      if (left) return -1;
      if (right) return 1;
      return `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`);
    });

    let schoolName = 'AL-BAYAAN';
    const schoolQuery = guard.admin.schoolId
      ? supabase.from('schools').select('name').eq('id', guard.admin.schoolId)
      : supabase.from('schools').select('name').limit(1);
    const { data: school } = await schoolQuery.maybeSingle();
    if (school?.name) schoolName = school.name;

    return NextResponse.json({
      success: true,
      data: {
        people,
        schoolName,
        stats: {
          total: people.length,
          withCard: people.filter((person) => Boolean(person.idNumber)).length,
          headmasters: people.filter((person) => person.role === 'headmaster').length,
        },
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: migrationError(err?.message) || err?.message || 'Erreur serveur.' },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  try {
    const supabase = getAdminClient();
    const body = await request.json().catch(() => ({}));
    const profileId = typeof body?.profileId === 'string' ? body.profileId.trim() : '';

    if (!profileId) {
      return NextResponse.json({ success: false, message: 'Personne introuvable.' }, { status: 400 });
    }

    const result = await applyStaffCardUpdates({
      supabase,
      profileId,
      body,
      allowIdentity: true,
    });

    if (!result.ok) {
      return NextResponse.json(
        { success: false, message: migrationError(result.message) || result.message },
        { status: result.status },
      );
    }

    const person = await loadPerson(supabase, profileId);
    return NextResponse.json({ success: true, message: 'Carte mise à jour.', data: { person } });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: migrationError(err?.message) || err?.message || 'Erreur serveur.' },
      { status: 500 },
    );
  }
}
