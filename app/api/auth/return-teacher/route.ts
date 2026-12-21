import { NextResponse } from 'next/server';
import { isAndroidPortal, isTemporarySessionFailure, verifyAndroidActivity } from '@/lib/androidSession';
import { getAdminClient, hasSupabaseAdminConfig } from '@/lib/terminalAuth';
import { isAdministrativeAuthAccount, teacherIdentity } from '@/lib/verifiedTeacher';

export const runtime = 'nodejs';
const reply = (body: object, status: number) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const denied = () => reply({ success: false }, 401);
const unavailable = () => reply({ success: false, retry: true }, 503);

export async function POST(request: Request) {
  const token = request.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token || !isAndroidPortal(request.headers.get('user-agent') ?? '')) return denied();
  const body = await request.json().catch(() => null);
  if (typeof body?.userId !== 'string' || typeof body?.marker !== 'string'
    || !verifyAndroidActivity(body.marker, 'teacher', body.userId)) return denied();
  if (!hasSupabaseAdminConfig()) return unavailable();

  try {
    const supabase = getAdminClient();
    const { data, error } = await supabase.auth.getUser(token);
    if (error) return isTemporarySessionFailure(error) ? unavailable() : denied();
    if (!data.user || await isAdministrativeAuthAccount(supabase, data.user.id)) return denied();
    const teacher = await teacherIdentity(supabase, data.user.id);
    return teacher?.userId === body.userId ? reply({ success: true }, 200) : denied();
  } catch {
    return unavailable();
  }
}
