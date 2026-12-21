import { NextResponse } from 'next/server';
import { getAdminClient, hasSupabaseAdminConfig } from '@/lib/terminalAuth';
import { phoneForTeacher, teacherPasswordValid, TEACHER_PASSWORD_MIN_LENGTH } from '@/lib/teacherLogin';
import { isAdministrativeAuthAccount, teacherIdentity } from '@/lib/verifiedTeacher';
import { loginTeachingRoles } from '@/lib/teacher';
import { isDirectionRole } from '@/lib/workspaceLogin';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const runtime = 'nodejs';

const reply = (data: object, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
const invalid = () => reply({ success: false, message: 'Identifiant ou mot de passe incorrect.' }, 401);

export async function POST(request: Request) {
  try {
    if (!supabaseUrl || !supabaseAnonKey || !hasSupabaseAdminConfig()) {
      return reply({ success: false, message: 'Connexion indisponible.' }, 503);
    }
    const body = await request.json().catch(() => ({}));
    const workspace = body.workspace;
    if (workspace !== undefined && workspace !== 'direction' && workspace !== 'teaching') return invalid();
    if (workspace === 'direction' && (body.phone || body.newPassword !== undefined)) return invalid();
    const phone = phoneForTeacher(body.phone);
    let email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if ((body.phone && !phone) || Boolean(phone) === Boolean(email) || email.length > 254 || !password || password.length > 256) return invalid();
    const admin = getAdminClient();
    let phoneAuthId: string | undefined;
    if (phone) {
      const lookup = await admin.from('teacher_login_accounts').select('auth_user_id').eq('phone', phone).maybeSingle();
      if (!lookup.data) return invalid();
      phoneAuthId = lookup.data.auth_user_id;
      const { data } = await admin.auth.admin.getUserById(lookup.data.auth_user_id);
      email = data.user?.email ?? '';
      if (!email) return invalid();
    } else if (email.endsWith('@connexion.albayan.local')) return invalid();

    const response = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: supabaseAnonKey, Authorization: `Bearer ${supabaseAnonKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
      signal: AbortSignal.timeout(15000), cache: 'no-store',
    });
    if (response.status === 429) return reply({ success: false, message: 'Trop de tentatives. Réessayez dans un instant.' }, 429);
    if (!response.ok) return invalid();
    const payload = await response.json();
    const authId = payload?.user?.id;
    if (typeof authId !== 'string' || (phoneAuthId && authId !== phoneAuthId)) return invalid();
    const { data: link, error } = await admin.from('teacher_login_accounts').select('teacher_id,email,phone,setup_expires_at')
      .eq('auth_user_id', authId).maybeSingle();
    if (error && !['42P01', 'PGRST205'].includes(error.code)) throw error;
    if (phoneAuthId && !link) return invalid();
    if (workspace === 'direction') {
      // This flow requires the independently authenticated admin account.
      if (link) return invalid();
      const { data: direction, error: directionError } = await admin.from('admins')
        .select('admin_level,users!inner(status)').eq('user_id', authId).eq('users.status', 'active').maybeSingle();
      if (directionError) throw directionError;
      if (!isDirectionRole(direction?.admin_level)) return invalid();
      return reply({ success: true, user: payload.user, directionRole: direction.admin_level, session: {
        access_token: payload.access_token, refresh_token: payload.refresh_token,
        expires_in: payload.expires_in, token_type: payload.token_type,
      } });
    }
    if (workspace === 'teaching' && !link && (
      await isAdministrativeAuthAccount(admin, authId) || !await teacherIdentity(admin, authId)
    )) return invalid();
    if (link) {
      if (await isAdministrativeAuthAccount(admin, authId)) return invalid();
      if (phone ? link.phone !== phone : link.email !== email) return invalid();
      const allowed = await admin.from('teacher_profiles').select('id,users!inner(status)')
        .eq('id', link.teacher_id).in('staff_role', loginTeachingRoles).eq('status', 'active').eq('users.status', 'active').maybeSingle();
      if (!allowed.data) return invalid();
      if (link.setup_expires_at) {
        if (!(Date.parse(link.setup_expires_at) > Date.now())) {
          return reply({ success: false, message: 'Ce code temporaire a expiré. Demandez un nouveau code à l’administration.' }, 403);
        }
        if (body.newPassword === undefined) return reply({ success: false, needsPassword: true });
        if (!teacherPasswordValid(body.newPassword) || body.newPassword === password) {
          return reply({ success: false, message: `Choisissez un mot de passe d’au moins ${TEACHER_PASSWORD_MIN_LENGTH} caractères, différent du code.` }, 400);
        }
        const reset = await admin.auth.admin.updateUserById(authId, { password: body.newPassword });
        if (reset.error) return reply({ success: false, message: 'Mot de passe refusé. Choisissez-en un autre.' }, 400);
        const done = await admin.from('teacher_login_accounts').update({ setup_expires_at: null })
          .eq('teacher_id', link.teacher_id).eq('auth_user_id', authId).eq('setup_expires_at', link.setup_expires_at)
          .select('teacher_id').maybeSingle();
        if (!done.data || done.error) {
          return reply({ success: false, message: 'Activation non finalisée. Réessayez avec le nouveau mot de passe ou contactez l’administration.' }, 409);
        }
        return reply({ success: true, activated: true });
      }
      if (body.newPassword !== undefined || !await teacherIdentity(admin, authId)) return invalid();
    } else if (body.newPassword !== undefined) return invalid();

    return reply({ success: true, user: payload.user, session: {
      access_token: payload.access_token, refresh_token: payload.refresh_token,
      expires_in: payload.expires_in, token_type: payload.token_type,
    } });
  } catch {
    return reply({ success: false, message: 'Impossible de joindre le service de connexion. Réessayez.' }, 503);
  }
}
