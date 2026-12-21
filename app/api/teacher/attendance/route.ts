import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { requireVerifiedTeacher } from '@/lib/verifiedTeacher';
import { isoDate, loadActiveClassStudents, loadTeacherClassScope, teacherResponseHeaders } from '@/lib/teacherClassScope';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const reply = (body: object, status = 200) => NextResponse.json(body, {status, headers: teacherResponseHeaders});
const fail = (message: string, status: number) => reply({success: false, message}, status);
const denied = () => fail('Cette classe ne vous est pas attribuée.', 403);
const validId = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 180;

export async function GET(request: Request) {
  try {
    const guard = await requireVerifiedTeacher(request);
    if (!guard.ok) return guard.response;
    const p = new URL(request.url).searchParams;
    const classId = p.get('classId'), date = p.get('date');
    if (!validId(classId) || !isoDate(date)) return fail('Classe ou date invalide.', 400);
    const scope = (await loadTeacherClassScope(guard.supabase, guard.teacherId, classId))[0];
    if (!scope) return denied();
    const students = await loadActiveClassStudents(guard.supabase, classId, scope.academic_year_id);
    if (!students.length) return reply({ success: true, data: [] });
    const { data, error } = await guard.supabase.from('attendance_records')
      .select('student_id,status,comment').eq('class_id', classId).eq('academic_year_id', scope.academic_year_id)
      .eq('date', date).in('student_id', students);
    if (error) throw error;
    return reply({ success: true, data: data || [] });
  } catch {
    return fail('Impossible de consulter cet appel.', 500);
  }
}

export async function POST(request: Request) {
  try {
    const guard = await requireVerifiedTeacher(request);
    if (!guard.ok) return guard.response;
    const body = await request.json().catch(() => null);
    const records: unknown[] = body?.records;
    if (!Array.isArray(records) || !records.length || records.length > 300) return fail('Appel invalide.', 400);
    const first = records[0] as Record<string, unknown> | null;
    const classId = first?.class_id, date = first?.date, year = first?.academic_year_id;
    if (!validId(classId) || !isoDate(date) || !validId(year)) return fail('Classe, année ou date invalide.', 400);
    const scope = (await loadTeacherClassScope(guard.supabase, guard.teacherId, classId))[0];
    if (!scope || year !== scope.academic_year_id) return denied();
    const students = new Set(await loadActiveClassStudents(guard.supabase, classId, year));
    const seen = new Set();
    const prepared = [];
    for (const value of records) {
      if (!value || typeof value !== 'object') return fail('Une ligne d’appel est invalide.', 400);
      const row = value as Record<string, unknown>;
      const id = row.student_id;
      if (!validId(id) || row.class_id !== classId || row.date !== date || row.academic_year_id !== year
        || !['present','absent','late','excused'].includes(String(row.status)) || seen.has(id)
        || (row.comment != null && (typeof row.comment !== 'string' || row.comment.length > 500))) {
        return fail('Une ligne d’appel est invalide.', 400);
      }
      if (!students.has(id)) return denied();
      seen.add(id);
      prepared.push({ id: `att-${randomUUID()}`, student_id: id, class_id: classId, date, academic_year_id: year,
        teacher_id: guard.teacherId, status: row.status, comment: row.comment ?? null });
    }
    const { data: current, error: currentError } = await guard.supabase.from('attendance_records')
      .select('id,student_id').eq('class_id', classId).eq('academic_year_id', year)
      .eq('date', date).in('student_id', [...seen] as string[]);
    if (currentError) throw currentError;
    const existingIds = new Map((current || []).map(row => [row.student_id, row.id]));
    for (const row of prepared) row.id = existingIds.get(row.student_id) ?? row.id;
    const { error } = await guard.supabase.from('attendance_records')
      .upsert(prepared, { onConflict: 'student_id,class_id,date,academic_year_id' });
    if (error) throw error;
    return reply({ success: true });
  } catch {
    return fail('Impossible d’enregistrer cet appel.', 500);
  }
}
