import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminGuard';
import { getAdminClient } from '@/lib/terminalAuth';

// ============================================================
// API — Suspension / réactivation / suppression d'un membre
//       du personnel (réservé au SUPER ADMIN)
//
// POST { profileId, action: 'suspend' | 'reactivate' | 'delete' }
//
// * suspend    → compte `suspended`, profil `inactive`, badges QR
//                révoqués : le QR ne fonctionne plus au scanner.
// * reactivate → compte et profil réactivés (le QR doit être
//                régénéré depuis « Badge personnel »).
// * delete     → suppression définitive du profil et du compte
//                (les pointages/notes liés suivent les cascades SQL).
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
    const profileId = typeof body?.profileId === 'string' ? body.profileId.trim() : '';
    const action = typeof body?.action === 'string' ? body.action : '';

    if (!profileId || !ACTIONS.has(action)) {
      return NextResponse.json(
        { success: false, message: 'Action ou personne invalide.' },
        { status: 400 },
      );
    }

    const { data: profile, error } = await supabase
      .from('teacher_profiles')
      .select('id, user_id, matricule, users (id, status, first_name, last_name)')
      .eq('id', profileId)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ success: false, message: error.message }, { status: 400 });
    }
    if (!profile) {
      return NextResponse.json(
        { success: false, message: 'Profil du personnel introuvable.' },
        { status: 404 },
      );
    }

    const user = Array.isArray((profile as any).users)
      ? (profile as any).users[0]
      : (profile as any).users;
    const userId = (profile as any).user_id as string;
    const fullName = `${user?.first_name || ''} ${user?.last_name || ''}`.trim();

    const revokeBadges = async (reason: string) => {
      await supabase
        .from('staff_badges')
        .update({
          status: 'revoked',
          revoked_at: new Date().toISOString(),
          revoked_reason: reason.slice(0, 200),
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', userId)
        .eq('status', 'active');
    };

    if (action === 'suspend') {
      const { error: userError } = await supabase
        .from('users')
        .update({ status: 'suspended', updated_at: new Date().toISOString() })
        .eq('id', userId);
      if (userError) {
        return NextResponse.json({ success: false, message: userError.message }, { status: 400 });
      }

      await supabase
        .from('teacher_profiles')
        .update({ status: 'inactive', updated_at: new Date().toISOString() })
        .eq('id', profileId);

      await revokeBadges('Compte suspendu par la direction');

      return NextResponse.json({
        success: true,
        message: `${fullName || 'Ce membre'} est suspendu : son QR est révoqué et ne fonctionne plus.`,
      });
    }

    if (action === 'reactivate') {
      const { error: userError } = await supabase
        .from('users')
        .update({ status: 'active', updated_at: new Date().toISOString() })
        .eq('id', userId);
      if (userError) {
        return NextResponse.json({ success: false, message: userError.message }, { status: 400 });
      }

      await supabase
        .from('teacher_profiles')
        .update({ status: 'active', updated_at: new Date().toISOString() })
        .eq('id', profileId);

      return NextResponse.json({
        success: true,
        message: `${fullName || 'Ce membre'} est réactivé. Régénérez son QR dans « Badge personnel ».`,
      });
    }

    // ---------- delete ----------
    await revokeBadges('Compte supprimé');

    const { error: profileError } = await supabase
      .from('teacher_profiles')
      .delete()
      .eq('id', profileId);

    if (profileError) {
      return NextResponse.json(
        {
          success: false,
          message: `Suppression impossible : ${profileError.message}`,
        },
        { status: 400 },
      );
    }

    const { error: userError } = await supabase.from('users').delete().eq('id', userId);
    if (userError) {
      return NextResponse.json(
        {
          success: false,
          message: `Le profil est supprimé mais le compte utilisateur ne l’est pas : ${userError.message}`,
        },
        { status: 400 },
      );
    }

    return NextResponse.json({
      success: true,
      message: `${fullName || 'Ce membre'} a été supprimé définitivement. Son QR ne fonctionne plus.`,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Erreur serveur.' },
      { status: 500 },
    );
  }
}
