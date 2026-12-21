import { NextResponse } from 'next/server';
import { getAdminClient, hasSupabaseAdminConfig } from '@/lib/terminalAuth';
import { requireVerifiedTeacher } from '@/lib/verifiedTeacher';

const respond = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
export const runtime = 'nodejs';

export async function GET(request: Request) {
  const role = new URL(request.url).searchParams.get('role');
  if (role !== 'parent' && role !== 'student' && role !== 'teacher') return respond({ success: false }, 400);
  if (!hasSupabaseAdminConfig()) return respond({ success: false }, 503);
  try {
    const db = getAdminClient();
    const token = request.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];
    if (!token) return respond({ success: false }, 401);
    let id: string;
    if (role === 'teacher') {
      const guard = await requireVerifiedTeacher(request);
      if (!guard.ok) return respond({ success: false }, guard.response.status);
      id = guard.userId;
    } else {
      const { data, error } = await db.auth.getUser(token);
      if (error || !data.user) return respond({ success: false }, 401);
      id = data.user.id;
    }
    const { data, error } = await db.rpc('read_attendance_inbox', { p_user_id: id, p_role: role });
    // App is safe to deploy before the optional inbox migration.
    if (error?.code === 'PGRST202' || error?.code === '42883') return respond({ success: true, notices: [] });
    if (error) throw error;
    const hours = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Lome', hour: '2-digit', minute: '2-digit' });
    const dates = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
    const sessions: Record<string,string> = { morning: 'Matin', afternoon: 'Après-midi', evening: 'Soir' };
    const notices = (data ?? []).map((row: {event_id:string; status:string; scanned_at:string; local_date:string; session:string; first_name?:string}) => {
      const status = row.status === 'late' ? 'Retard enregistré' : 'Présence confirmée';
      return {
        id: 'qr:' + row.event_id,
        message: role === 'parent' ? status + ' : ' + (row.first_name || 'votre enfant') : status,
        time: dates.format(new Date(row.local_date)) + ' · ' + hours.format(new Date(row.scanned_at))
          + (sessions[row.session] ? ' · ' + sessions[row.session] : ''),
      };
    });
    return respond({ success: true, notices });
  } catch {
    return respond({ success: false }, 503);
  }
}
