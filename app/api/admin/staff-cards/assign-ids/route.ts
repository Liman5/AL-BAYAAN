import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminGuard';
import { getAdminClient } from '@/lib/terminalAuth';
import { ensureStaffIdNumber } from '@/lib/staffIdNumbers';
import { staffCardMigrationError } from '@/lib/staffCards';

// ============================================================
// API — Attribution automatique des numéros d'ID manquants
//
// POST → parcourt les profils du personnel sans numéro d'ID et leur
//        attribue le prochain numéro libre (ALBYN/TCHR/25/13, …).
//
// Idempotent : les profils déjà numérotés ne changent pas. Appelé
// automatiquement par le module « Cartes d'identité » pour que
// chaque nouvelle personne ait sa carte, sans manipulation.
// ============================================================

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST() {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  try {
    const supabase = getAdminClient();

    const { data, error } = await supabase
      .from('teacher_profiles')
      .select('id, matricule, created_at, school_id')
      .or('id_number.is.null,id_number.eq.')
      .order('created_at', { ascending: true });

    if (error) {
      return NextResponse.json(
        { success: false, message: staffCardMigrationError(error.message) || error.message },
        { status: 400 },
      );
    }

    const assigned: Array<{ profileId: string; idNumber: string }> = [];
    const failed: string[] = [];
    const schoolId = guard.admin.schoolId;

    const rows = ((data || []) as any[]).filter(
      (row) => !schoolId || !row.school_id || row.school_id === schoolId,
    );

    for (const row of rows) {
      const result = await ensureStaffIdNumber(supabase, row.id);
      if (result.idNumber) {
        assigned.push({ profileId: row.id, idNumber: result.idNumber });
      } else {
        failed.push(row.id);
      }
    }

    return NextResponse.json({
      success: true,
      message:
        assigned.length > 0
          ? `${assigned.length} numéro(s) d’ID attribué(s) automatiquement.`
          : 'Tous les profils ont déjà un numéro d’ID.',
      data: { assigned, failed },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Erreur serveur.' },
      { status: 500 },
    );
  }
}
