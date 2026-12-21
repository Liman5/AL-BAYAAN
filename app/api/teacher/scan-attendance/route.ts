import { NextResponse } from 'next/server';
import { requireVerifiedTeacher } from '@/lib/verifiedTeacher';
import { isoDate, loadActiveClassStudents, loadTeacherClassScope, teacherResponseHeaders } from '@/lib/teacherClassScope';

const respond = (body: object, status = 200) => NextResponse.json(body, { status, headers: teacherResponseHeaders });
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const guard = await requireVerifiedTeacher(request);
    if (!guard.ok) return guard.response;
    const p = new URL(request.url).searchParams;
    const classId = p.get('classId'), date = p.get('date');
    if (!classId || classId.length > 180 || !isoDate(date)) return respond({ success: false, message: 'Classe ou date invalide.' }, 400);
    const scope = (await loadTeacherClassScope(guard.supabase, guard.teacherId, classId))[0];
    if (!scope) return respond({ success: false, message: 'Cette classe ne vous est pas attribuée.' }, 403);
    const studentIds = await loadActiveClassStudents(guard.supabase, classId, scope.academic_year_id);
    if (!studentIds.length) return respond({ success: true, data: { scans: [], scannedCount: 0, lateCount: 0, studentIds: [] } });
    const { data, error } = await guard.supabase.from('terminal_attendance_events')
      .select('student_id,student_code,scanned_at,status,session').in('student_id', studentIds)
      .eq('local_date', date).in('status', ['present', 'late']).order('scanned_at', { ascending: true });
    if (error) throw error;
    // Un seul élève compte une seule fois, même s'il a pointé à plusieurs sessions.
    const scans = [...new Map((data ?? []).map(row => [row.student_id, {
      studentId: row.student_id, studentCode: row.student_code, scannedAt: row.scanned_at,
      status: row.status, session: row.session,
    }])).values()];
    return respond({ success: true, data: { scans, scannedCount: scans.length,
      lateCount: scans.filter(scan => scan.status === 'late').length, studentIds } });
  } catch {
    return respond({ success: false, message: 'Impossible de consulter les pointages.' }, 500);
  }
}
