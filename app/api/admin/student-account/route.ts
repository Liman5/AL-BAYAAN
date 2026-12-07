import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminGuard';
import { getAdminClient } from '@/lib/terminalAuth';

// ============================================================
// API — Suspension / réactivation / suppression d'un ÉLÈVE
//       (réservé au SUPER ADMIN)
//
// POST { studentId, action: 'suspend' | 'reactivate' | 'delete' }
//
// * suspend    → compte `suspended`, élève `inactive`, badges QR
//                révoqués : le QR ne fonctionne plus au scanner.
// * reactivate → compte et élève réactivés (QR à régénérer).
// * delete     → suppression définitive de l'élève et de son compte
//                (inscriptions, notes, présences et paiements liés
//                suivent les cascades SQL).
// ============================================================

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ACTIONS = new Set(['suspend', 'reactivate', 'delete']);

export async function POST(request: Request) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  if (guard.admin.adminLevel !== 'super_admin') {
    return NextResponse.json(
      {
        success: false,
        message:
          'Action réservée au super administrateur. Demandez à la direction de la plateforme.',
      },
      { status: 403 },
    );
  }

  try {
    const supabase = getAdminClient();
    const body = await request.json().catch(() => ({}));
    const studentId = typeof body?.studentId === 'string' ? body.studentId.trim() : '';
    const action = typeof body?.action === 'string' ? body.action : '';

    if (!studentId || !ACTIONS.has(action)) {
      return NextResponse.json(
        { success: false, message: 'Action ou élève invalide.' },
        { status: 400 },
      );
    }

    const { data: student, error } = await supabase
      .from('students')
      .select('id, matricule, user_id, status, users (id, status, first_name, last_name)')
      .eq('id', studentId)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ success: false, message: error.message }, { status: 400 });
    }
    if (!student) {
      return NextResponse.json({ success: false, message: 'Élève introuvable.' }, { status: 404 });
    }

    const user = Array.isArray((student as any).users)
      ? (student as any).users[0]
      : (student as any).users;
    const userId = (student as any).user_id as string;
    const fullName = `${user?.first_name || ''} ${user?.last_name || ''}`.trim();

    const revokeBadges = async (reason: string) => {
      await supabase
        .from('student_badges')
        .update({
          status: 'revoked',
          revoked_at: new Date().toISOString(),
          revoked_reason: reason.slice(0, 200),
          updated_at: new Date().toISOString(),
        })
        .eq('student_id', studentId)
        .eq('status', 'active');
    };

    if (action === 'suspend') {
      if (userId) {
        const { error: userError } = await supabase
          .from('users')
          .update({ status: 'suspended', updated_at: new Date().toISOString() })
          .eq('id', userId);
        if (userError) {
          return NextResponse.json(
            { success: false, message: userError.message },
            { status: 400 },
          );
        }
      }

      await supabase
        .from('students')
        .update({ status: 'inactive', updated_at: new Date().toISOString() })
        .eq('id', studentId);

      await revokeBadges('Élève suspendu par la direction');

      return NextResponse.json({
        success: true,
        message: `${fullName || 'Cet élève'} est suspendu : son QR est révoqué et ne fonctionne plus.`,
      });
    }

    if (action === 'reactivate') {
      if (userId) {
        const { error: userError } = await supabase
          .from('users')
          .update({ status: 'active', updated_at: new Date().toISOString() })
          .eq('id', userId);
        if (userError) {
          return NextResponse.json(
            { success: false, message: userError.message },
            { status: 400 },
          );
        }
      }

      await supabase
        .from('students')
        .update({ status: 'active', updated_at: new Date().toISOString() })
        .eq('id', studentId);

      return NextResponse.json({
        success: true,
        message: `${fullName || 'Cet élève'} est réactivé. Régénérez son QR dans « Badges QR ».`,
      });
    }

    // ---------- delete ----------
    await revokeBadges('Élève supprimé');

    const { error: studentError } = await supabase
      .from('students')
      .delete()
      .eq('id', studentId);

    if (studentError) {
      return NextResponse.json(
        { success: false, message: `Suppression impossible : ${studentError.message}` },
        { status: 400 },
      );
    }

    if (userId) {
      const { error: userError } = await supabase.from('users').delete().eq('id', userId);
      if (userError) {
        return NextResponse.json(
          {
            success: false,
            message: `L’élève est supprimé mais son compte utilisateur ne l’est pas : ${userError.message}`,
          },
          { status: 400 },
        );
      }
    }

    return NextResponse.json({
      success: true,
      message: `${fullName || 'Cet élève'} a été supprimé définitivement. Son QR ne fonctionne plus.`,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Erreur serveur.' },
      { status: 500 },
    );
  }
}
