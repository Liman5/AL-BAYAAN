import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getAdminClient, hasSupabaseAdminConfig } from '@/lib/terminalAuth';
import { applyStaffCardUpdates } from '@/lib/staffCardUpdates';
import { ensureStaffIdNumber } from '@/lib/staffIdNumbers';
import {
  STAFF_CARD_COLUMNS,
  mapStaffCardRow,
  staffCardMigrationError,
} from '@/lib/staffCards';

// ============================================================
// API — Carte d'identité de l'enseignant connecté
//
// L'enseignant ne voit QUE sa propre carte. L'identité vient du
// cookie `userId` posé à la connexion, puis vérifiée en base :
// le profil `teacher_profiles` doit exister pour cet utilisateur.
//
// Champs modifiables par l'enseignant : nom, date de naissance,
// sexe, profession, adresse, téléphone, photo et cadre de la photo.
// Le numéro d'ID et le rôle restent réservés à l'administration.
// ============================================================

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function resolveOwnProfile() {
  if (!hasSupabaseAdminConfig()) {
    return {
      error: NextResponse.json(
        { success: false, message: 'Configuration Supabase manquante.' },
        { status: 500 },
      ),
    };
  }

  const cookieStore = await cookies();
  const userId = cookieStore.get('userId')?.value;

  if (!userId) {
    return {
      error: NextResponse.json(
        { success: false, message: 'Session introuvable. Reconnectez-vous.' },
        { status: 401 },
      ),
    };
  }

  const supabase = getAdminClient();
  const { data, error } = await supabase
    .from('teacher_profiles')
    .select(STAFF_CARD_COLUMNS)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    return {
      error: NextResponse.json(
        { success: false, message: staffCardMigrationError(error.message) || error.message },
        { status: 400 },
      ),
    };
  }

  if (!data) {
    return {
      error: NextResponse.json(
        {
          success: false,
          message: 'Aucune carte d’identité n’est associée à ce compte.',
        },
        { status: 404 },
      ),
    };
  }

  // Une carte sans numéro d'ID ne serait pas valable : on l'attribue
  // automatiquement (idempotent) à la première ouverture.
  const row = data as any;
  const ensured = await ensureStaffIdNumber(supabase, row.id);
  if (ensured.assigned && ensured.idNumber) {
    row.id_number = ensured.idNumber;
  }

  return { supabase, person: mapStaffCardRow(row), userId };
}

export async function GET() {
  const result = await resolveOwnProfile();
  if ('error' in result) return result.error;

  // Année scolaire active → « Academic Year » du verso (texte dynamique).
  let academicYearName: string | null = null;
  const { data: years } = await result.supabase
    .from('academic_years')
    .select('name, is_active, start_date')
    .order('start_date', { ascending: false });
  const activeYear = (years || []).find((year: any) => year.is_active) || (years || [])[0] || null;
  if (activeYear?.name) academicYearName = String(activeYear.name);

  return NextResponse.json({
    success: true,
    data: { person: result.person, academicYearName },
  });
}

export async function PATCH(request: Request) {
  const own = await resolveOwnProfile();
  if ('error' in own) return own.error;

  try {
    const body = await request.json().catch(() => ({}));

    const updated = await applyStaffCardUpdates({
      supabase: own.supabase,
      profileId: own.person.profileId,
      body,
      allowIdentity: false,
    });

    if (!updated.ok) {
      return NextResponse.json(
        { success: false, message: staffCardMigrationError(updated.message) || updated.message },
        { status: updated.status },
      );
    }

    const { data, error } = await own.supabase
      .from('teacher_profiles')
      .select(STAFF_CARD_COLUMNS)
      .eq('id', own.person.profileId)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ success: false, message: error.message }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      message: 'Votre carte a été mise à jour.',
      data: { person: data ? mapStaffCardRow(data) : own.person },
    });
  } catch (err: any) {
    return NextResponse.json(
      {
        success: false,
        message: staffCardMigrationError(err?.message) || err?.message || 'Erreur serveur.',
      },
      { status: 500 },
    );
  }
}
