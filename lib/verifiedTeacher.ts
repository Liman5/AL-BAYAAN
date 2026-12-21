import { NextResponse } from 'next/server';
import { getAdminClient, hasSupabaseAdminConfig } from '@/lib/terminalAuth';

export async function teacherIdentity(supabase: ReturnType<typeof getAdminClient>, authUserId: string) {
  const { data: link, error: linkError } = await supabase.from('teacher_login_accounts')
    .select('teacher_id,setup_expires_at').eq('auth_user_id', authUserId).maybeSingle();
  // Existing UUID-bound teachers can still use their account before migration 44.
  if (linkError && !['42P01', 'PGRST205'].includes(linkError.code)) throw linkError;
  if (link?.setup_expires_at) return null;
  let query = supabase.from('teacher_profiles').select('id,user_id,school_id,users!inner(status)')
    .eq('staff_role', 'teacher').eq('status', 'active').eq('users.status', 'active');
  query = link ? query.eq('id', link.teacher_id) : query.eq('user_id', authUserId);
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return data ? { teacherId: data.id as string, userId: data.user_id as string, schoolId: data.school_id as string | null } : null;
}

export async function requireVerifiedTeacher(request: Request) {
  const fail = (message: string, status: number) => ({
    ok: false as const, response: NextResponse.json({ success: false, message }, { status }),
  });
  if (!hasSupabaseAdminConfig()) return fail('Connexion indisponible.', 503);
  const token = request.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token) return fail('Reconnectez-vous à votre espace enseignant.', 401);
  try {
    const supabase = getAdminClient();
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user) return fail('Session expirée.', 401);
    const teacher = await teacherIdentity(supabase, data.user.id);
    if (!teacher) return fail('Aucun profil enseignant actif et activé.', 403);
    return { ok: true as const, supabase, ...teacher };
  } catch {
    return fail('Impossible de vérifier le compte enseignant.', 503);
  }
}
