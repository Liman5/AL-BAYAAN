import { NextResponse } from 'next/server';
import { getAdminClient, hasSupabaseAdminConfig } from '@/lib/terminalAuth';

export async function requireVerifiedAdmin(request: Request) {
  const fail = (message: string, status: number) => ({
    ok: false as const, response: NextResponse.json({ success: false, message }, { status }),
  });
  if (!hasSupabaseAdminConfig()) return fail('Configuration Supabase manquante.', 500);
  const token = request.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token) return fail('Reconnectez-vous avec votre compte administrateur.', 401);
  const supabase = getAdminClient();
  const result = await supabase.auth.getUser(token);
  if (result.error || !result.data.user) return fail('Session expirée. Reconnectez-vous.', 401);
  const { data, error } = await supabase
    .from('admins').select('school_id, users!inner(status)')
    .eq('user_id', result.data.user.id).eq('users.status', 'active').maybeSingle();
  if (error) return fail('Impossible de vérifier les droits administrateur.', 500);
  if (!data) return fail('Accès administrateur requis.', 403);
  return { ok: true as const, supabase, schoolId: data.school_id as string | null, userId: result.data.user.id };
}
