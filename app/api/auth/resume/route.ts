import { NextRequest, NextResponse } from 'next/server';
import {
  ANDROID_ACTIVITY_COOKIE,
  AUTH_ROLE_COOKIE,
  AUTH_USER_COOKIE,
  isAndroidPortal,
  isTemporarySessionFailure,
  verifyAndroidActivity,
  workspaceForRole,
} from '@/lib/androidSession';
import { getAdminClient, hasSupabaseAdminConfig } from '@/lib/terminalAuth';
import { teacherIdentity } from '@/lib/verifiedTeacher';

export const runtime = 'nodejs';
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const denied = () => reply({ success: false }, 401);
const unavailable = () => reply({ success: false, retry: true }, 503);

export async function POST(request: NextRequest) {
  const marker = verifyAndroidActivity(
    request.cookies.get(ANDROID_ACTIVITY_COOKIE)?.value,
    request.cookies.get(AUTH_ROLE_COOKIE)?.value,
    request.cookies.get(AUTH_USER_COOKIE)?.value,
  );
  const token = request.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!marker || !token || !isAndroidPortal(request.headers.get('user-agent') ?? '')) return denied();
  if (!hasSupabaseAdminConfig()) return unavailable();

  try {
    const supabase = getAdminClient();
    const { data, error } = await supabase.auth.getUser(token);
    if (error) return isTemporarySessionFailure(error) ? unavailable() : denied();
    if (!data.user) return denied();

    const { role, userId } = marker;
    let matches = false;
    if (role === 'super_admin' || role === 'school_admin') {
      if (data.user.id !== userId) return denied();
      const { data: admin, error: adminError } = await supabase.from('admins')
        .select('admin_level,users!inner(status)').eq('user_id', userId)
        .eq('admin_level', role).eq('users.status', 'active').maybeSingle();
      if (adminError) return unavailable();
      matches = admin?.admin_level === role;
    } else if (role === 'teacher') {
      matches = (await teacherIdentity(supabase, data.user.id))?.userId === userId;
    } else if (role === 'student' || role === 'parent') {
      const linkedProfile = await supabase.from('users').select('id,email,status').eq('id', userId).maybeSingle();
      if (linkedProfile.error) return unavailable();
      const profile = linkedProfile.data;
      const sameAuthUser = data.user.id === userId || Boolean(
        data.user.email_confirmed_at && data.user.email && profile?.email
        && profile.email.toLowerCase() === data.user.email.toLowerCase(),
      );
      if (!sameAuthUser || profile?.status !== 'active') return denied();
      const result = await supabase.from(role === 'student' ? 'students' : 'parents')
        .select('id').eq('user_id', userId).maybeSingle();
      if (result.error) return unavailable();
      matches = Boolean(result.data?.id);
    }

    const destination = workspaceForRole(role);
    return matches && destination ? reply({ success: true, destination }) : denied();
  } catch {
    return unavailable();
  }
}
